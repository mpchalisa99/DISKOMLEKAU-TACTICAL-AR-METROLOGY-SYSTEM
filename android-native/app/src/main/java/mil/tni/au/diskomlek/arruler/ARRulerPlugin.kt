package mil.tni.au.diskomlek.arruler

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.PointF
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.view.PixelCopy
import android.view.Surface
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Camera
import com.google.ar.core.Config
import com.google.ar.core.Coordinates2d
import com.google.ar.core.DepthPoint
import com.google.ar.core.Frame
import com.google.ar.core.HitResult
import com.google.ar.core.InstantPlacementPoint
import com.google.ar.core.Plane
import com.google.ar.core.Point
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.NotYetAvailableException
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.objects.DetectedObject
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.ObjectDetector
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.sqrt

/**
 * DISKOMLEK-AR RULER Capacitor Native Plugin
 *
 * Bridges real Google ARCore (3D Plane Detection & Depth API), Google ML Kit
 * (Real-Time Multi-Object Detection & Tracking), Android SensorManager (IMU Pitch/Roll),
 * Android LocationManager (GPS + Network), ARCore Flash Torch, and Haptic Vibrator.
 */
@CapacitorPlugin(
    name = "ARRulerPlugin",
    permissions = [
        Permission(
            alias = "camera",
            strings = [Manifest.permission.CAMERA]
        ),
        Permission(
            alias = "location",
            strings = [Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION]
        )
    ]
)
class ARRulerPlugin : Plugin(), GLSurfaceView.Renderer, SensorEventListener, LocationListener {

    companion object {
        private const val TAG = "ARRulerPlugin"
        private const val ML_KIT_INTERVAL_MS = 90L
        private const val JS_EMIT_INTERVAL_MS = 50L
    }

    private val pluginScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val mainHandler = Handler(Looper.getMainLooper())

    private var arContainer: FrameLayout? = null
    private var glSurfaceView: GLSurfaceView? = null
    private var overlayView: ARCoreOverlayView? = null
    private var backgroundRenderer = CameraBackgroundRenderer()

    private var arSession: Session? = null
    private var objectDetector: ObjectDetector? = null
    private var depthApiSupported = false
    private var installRequested = false
    private var sessionActive = false
    @Volatile private var torchEnabled = false
    @Volatile private var cameraTextureBound = false

    private var viewportWidth = 1
    private var viewportHeight = 1
    private var displayGeometryChanged = true

    // Active HUD state
    @Volatile private var activeUnit = "CM"
    @Volatile private var activeMode = "AUTO_MULTI_OBJECT"
    @Volatile private var isFrozen = false

    // Pending actions evaluated safely on the ARCore GL thread
    private val pendingManualTap = AtomicReference<PointF?>(null)
    private val pendingCaliperEdit = AtomicReference<CaliperAdjustment?>(null)

    private data class CaliperAdjustment(
        val trackingId: Int,
        val edge: String,
        val normX: Float,
        val normY: Float
    )

    private data class MlKitBatch(
        val imageWidth: Int,
        val imageHeight: Int,
        val rotationDegrees: Int,
        val objects: List<DetectedObject>
    )

    private val latestMlKitBatch = AtomicReference<MlKitBatch?>(null)
    private val isMlKitBusy = AtomicBoolean(false)
    private var lastMlKitTimestampMs = 0L
    private var lastJsEmitTimestampMs = 0L

    private data class CachedMeasuredObject(
        val trackingId: Int,
        val label: String,
        val confidence: Float,
        val depthSource: String,
        var topLeftWorld: FloatArray,
        var topRightWorld: FloatArray,
        var bottomRightWorld: FloatArray,
        var bottomLeftWorld: FloatArray,
        var centerWorld: FloatArray,
        var depthCm: Float,
        var cameraPoseTranslation: FloatArray
    )

    private var frozenObjects: MutableList<CachedMeasuredObject> = mutableListOf()
    private var frozenViewMatrix = FloatArray(16)
    private var frozenProjMatrix = FloatArray(16)

    private data class ManualAnchor(
        val id: Int,
        val world: FloatArray,
        val depthSource: String
    )

    private var manualAnchorA: ManualAnchor? = null
    private var manualAnchorB: ManualAnchor? = null
    private var manualPointCounter = 0

    // Real hardware IMU sensors (Pitch, Roll, Yaw)
    private var sensorManager: SensorManager? = null
    private val rotationMatrix = FloatArray(9)
    private val orientationAngles = FloatArray(3)
    @Volatile private var pitchDeg = 0f
    @Volatile private var rollDeg = 0f
    @Volatile private var yawDeg = 0f

    // Real GPS telemetry
    private var locationManager: LocationManager? = null
    @Volatile private var lastKnownLocation: Location? = null

    private var pendingStartCall: PluginCall? = null

    override fun load() {
        super.load()
        sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

        val options = ObjectDetectorOptions.Builder()
            .setDetectorMode(ObjectDetectorOptions.STREAM_MODE)
            .enableMultipleObjects()
            .enableClassification()
            .build()
        objectDetector = ObjectDetection.getClient(options)
    }

    @PluginMethod
    fun startARSession(call: PluginCall) {
        activeUnit = call.getString("unit") ?: "CM"
        activeMode = call.getString("mode") ?: "AUTO_MULTI_OBJECT"

        if (getPermissionState("camera") != PermissionState.GRANTED) {
            pendingStartCall = call
            requestAllPermissions(call, "permissionsCallback")
            return
        }

        initializeArCoreAndViews(call)
    }

    @PermissionCallback
    private fun permissionsCallback(call: PluginCall) {
        val pending = pendingStartCall ?: call
        pendingStartCall = null
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            initializeArCoreAndViews(pending)
        } else {
            pending.reject("CAMERA_PERMISSION_DENIED", "Camera permission is required for ARCore metrology.")
        }
    }

    @SuppressLint("MissingPermission")
    private fun initializeArCoreAndViews(call: PluginCall) {
        val act = activity ?: run {
            call.reject("NO_ACTIVITY", "Host Activity unavailable.")
            return
        }

        mainHandler.post {
            try {
                // Proper Google ARCore installation & availability flow
                when (ArCoreApk.getInstance().requestInstall(act, !installRequested)) {
                    ArCoreApk.InstallStatus.INSTALL_REQUESTED -> {
                        installRequested = true
                        pendingStartCall = call
                        return@post
                    }
                    ArCoreApk.InstallStatus.INSTALLED -> Unit
                }

                if (arSession == null) {
                    val session = Session(act)
                    depthApiSupported = session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)
                    val config = Config(session).apply {
                        focusMode = Config.FocusMode.AUTO
                        planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
                        updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                        depthMode = if (depthApiSupported) {
                            Config.DepthMode.AUTOMATIC
                        } else {
                            Config.DepthMode.DISABLED
                        }
                        flashMode = if (torchEnabled) Config.FlashMode.TORCH else Config.FlashMode.OFF
                        instantPlacementMode = Config.InstantPlacementMode.LOCAL_Y_UP
                    }
                    session.configure(config)
                    arSession = session
                    cameraTextureBound = false
                }

                mountNativeArLayers()
                startHardwareSensors()
                arSession?.resume()
                glSurfaceView?.onResume()
                sessionActive = true

                val availability = ArCoreApk.getInstance().checkAvailability(act)
                val res = JSObject().apply {
                    put("started", true)
                    put("depthApiSupported", depthApiSupported)
                    put("arCoreAvailability", availability.name)
                }
                call.resolve(res)
            } catch (e: UnavailableUserDeclinedInstallationException) {
                call.reject("ARCORE_DECLINED", "Google Play Services for AR installation declined.")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to initialize ARCore session", e)
                call.reject("ARCORE_INIT_FAILED", e.localizedMessage ?: "Unknown ARCore error")
            }
        }
    }

    private fun mountNativeArLayers() {
        val act = activity ?: return
        val webView = bridge.webView
        val parent = webView.parent as? ViewGroup ?: return

        act.window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        act.window.decorView.setBackgroundColor(Color.TRANSPARENT)
        parent.setBackgroundColor(Color.TRANSPARENT)
        webView.setBackgroundColor(Color.TRANSPARENT)

        if (arContainer == null) {
            val container = FrameLayout(act).apply {
                setBackgroundColor(Color.TRANSPARENT)
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            }

            val glView = GLSurfaceView(act).apply {
                preserveEGLContextOnPause = true
                setEGLContextClientVersion(2)
                setEGLConfigChooser(8, 8, 8, 8, 16, 0)
                holder.setFormat(PixelFormat.TRANSLUCENT)
                setZOrderMediaOverlay(false)
                setRenderer(this@ARRulerPlugin)
                renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
            }

            val overlay = ARCoreOverlayView(act).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }

            container.addView(glView)
            container.addView(overlay)

            // Mount underneath transparent Capacitor WebView at index 0
            parent.addView(container, 0)
            webView.bringToFront()

            arContainer = container
            glSurfaceView = glView
            overlayView = overlay
        }
    }

    @SuppressLint("MissingPermission")
    private fun startHardwareSensors() {
        sensorManager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)?.let { sensor ->
            sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)
        }

        if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
            == PackageManager.PERMISSION_GRANTED
        ) {
            try {
                if (locationManager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true) {
                    locationManager?.requestLocationUpdates(
                        LocationManager.GPS_PROVIDER,
                        2000L,
                        1.0f,
                        this,
                        Looper.getMainLooper()
                    )
                }
                if (locationManager?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true) {
                    locationManager?.requestLocationUpdates(
                        LocationManager.NETWORK_PROVIDER,
                        3000L,
                        5.0f,
                        this,
                        Looper.getMainLooper()
                    )
                }
                lastKnownLocation = locationManager?.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                    ?: locationManager?.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
                    ?: locationManager?.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER)
            } catch (e: Exception) {
                Log.w(TAG, "Location listener unavailable", e)
            }
        }
    }

    @PluginMethod
    fun stopARSession(call: PluginCall) {
        mainHandler.post {
            sessionActive = false
            sensorManager?.unregisterListener(this)
            locationManager?.removeUpdates(this)
            glSurfaceView?.onPause()
            arSession?.pause()
            call.resolve()
        }
    }

    @PluginMethod
    fun setTorch(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        torchEnabled = enabled
        val session = arSession
        if (session != null) {
            mainHandler.post {
                try {
                    val config = session.config
                    config.flashMode = if (enabled) Config.FlashMode.TORCH else Config.FlashMode.OFF
                    session.configure(config)
                    call.resolve(JSObject().apply { put("enabled", torchEnabled) })
                } catch (e: Exception) {
                    call.reject("TORCH_FAILED", e.localizedMessage ?: "Flash torch unsupported")
                }
            }
        } else {
            call.resolve(JSObject().apply { put("enabled", torchEnabled) })
        }
    }

    @PluginMethod
    fun triggerHaptic(call: PluginCall) {
        val durationMs = (call.getInt("durationMs") ?: 25).toLong()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(
                    VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE)
                )
            } else {
                @Suppress("DEPRECATION")
                val v = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    v.vibrate(durationMs)
                }
            }
        } catch (_: Exception) {
        }
        call.resolve()
    }

    @PluginMethod
    fun setDetectionMode(call: PluginCall) {
        activeMode = call.getString("mode") ?: "AUTO_MULTI_OBJECT"
        call.resolve()
    }

    @PluginMethod
    fun setMeasurementUnit(call: PluginCall) {
        activeUnit = call.getString("unit") ?: "CM"
        call.resolve()
    }

    @PluginMethod
    fun setFrozen(call: PluginCall) {
        val frozen = call.getBoolean("frozen") ?: false
        isFrozen = frozen
        if (!frozen) {
            frozenObjects.clear()
        }
        val res = JSObject().apply { put("frozen", isFrozen) }
        call.resolve(res)
    }

    @PluginMethod
    fun addManualPoint(call: PluginCall) {
        val nx = call.getFloat("normX")
        val ny = call.getFloat("normY")
        if (nx == null || ny == null) {
            call.reject("INVALID_COORDS", "normX and normY are required.")
            return
        }
        pendingManualTap.set(PointF(nx, ny))
        val res = JSObject().apply {
            put("accepted", true)
            put("manualSpan", buildManualSpanJson(null, null))
        }
        call.resolve(res)
    }

    @PluginMethod
    fun clearManualPoints(call: PluginCall) {
        manualAnchorA = null
        manualAnchorB = null
        call.resolve()
    }

    @PluginMethod
    fun updateCaliperEdge(call: PluginCall) {
        val trackingId = call.getInt("trackingId") ?: run {
            call.reject("MISSING_ID", "trackingId is required.")
            return
        }
        val edge = call.getString("edge") ?: "right"
        val nx = call.getFloat("normX") ?: 0.5f
        val ny = call.getFloat("normY") ?: 0.5f

        pendingCaliperEdit.set(CaliperAdjustment(trackingId, edge, nx, ny))
        call.resolve(JSObject().apply { put("updated", true) })
    }

    @PluginMethod
    fun captureTacticalSnapshot(call: PluginCall) {
        val glView = glSurfaceView
        val overlay = overlayView
        if (glView == null || overlay == null) {
            call.reject("AR_NOT_ACTIVE", "ARCore viewport is not active.")
            return
        }

        val unit = call.getString("unit") ?: activeUnit
        val includeWatermark = call.getBoolean("includeWatermark") ?: true

        val bitmap = Bitmap.createBitmap(glView.width, glView.height, Bitmap.Config.ARGB_8888)
        PixelCopy.request(glView, bitmap, { copyResult ->
            if (copyResult != PixelCopy.SUCCESS) {
                call.reject("CAPTURE_FAILED", "PixelCopy failed with code $copyResult")
                return@request
            }

            try {
                val combined = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(combined)
                canvas.drawBitmap(bitmap, 0f, 0f, null)
                overlay.draw(canvas)

                val timestampIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
                    .format(Date())

                if (includeWatermark) {
                    drawTacticalWatermark(canvas, combined.width, combined.height, timestampIso, unit)
                }

                val savedUri = saveBitmapToMediaStore(combined, "DISKOMLEK_AR_${System.currentTimeMillis()}.png")

                val previewStream = ByteArrayOutputStream()
                val scaledPreview = Bitmap.createScaledBitmap(
                    combined,
                    minOf(720, combined.width),
                    (minOf(720, combined.width) * combined.height) / maxOf(1, combined.width),
                    true
                )
                scaledPreview.compress(Bitmap.CompressFormat.JPEG, 82, previewStream)
                val base64 = Base64.encodeToString(previewStream.toByteArray(), Base64.NO_WRAP)

                val gpsObj = lastKnownLocation?.let { loc ->
                    JSObject().apply {
                        put("latitude", loc.latitude)
                        put("longitude", loc.longitude)
                        put("altitudeM", if (loc.hasAltitude()) loc.altitude else null)
                        put("accuracyM", loc.accuracy)
                    }
                }

                val result = JSObject().apply {
                    put("saved", true)
                    put("filePath", savedUri)
                    put("contentUri", savedUri)
                    put("timestampIso", timestampIso)
                    put("gps", gpsObj)
                    put("pitchDeg", pitchDeg.toDouble())
                    put("rollDeg", rollDeg.toDouble())
                    put("previewBase64", "data:image/jpeg;base64,$base64")
                }
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("SAVE_FAILED", e.localizedMessage ?: "Failed to save snapshot")
            }
        }, mainHandler)
    }

    private fun drawTacticalWatermark(
        canvas: Canvas,
        width: Int,
        height: Int,
        timestampIso: String,
        unit: String
    ) {
        val barHeight = 132f
        val bgPaint = Paint().apply {
            color = Color.argb(230, 7, 11, 18)
            style = Paint.Style.FILL
        }
        val borderPaint = Paint().apply {
            color = Color.parseColor("#00F0FF")
            strokeWidth = 3f
        }
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#00F0FF")
            textSize = 30f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        }
        val metaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 24f
            typeface = Typeface.MONOSPACE
        }

        val top = height - barHeight
        canvas.drawRect(0f, top, width.toFloat(), height.toFloat(), bgPaint)
        canvas.drawLine(0f, top, width.toFloat(), top, borderPaint)

        val gpsText = lastKnownLocation?.let {
            String.format(Locale.US, "GPS %.6f, %.6f (±%.1fm)", it.latitude, it.longitude, it.accuracy)
        } ?: "GPS: NO FIX"

        val imuText = String.format(Locale.US, "PITCH %+.1f° | ROLL %+.1f° | UNIT %s", pitchDeg, rollDeg, unit)

        canvas.drawText("DISKOMLEKAU // TACTICAL AR-METROLOGY CAPTURE", 32f, top + 46f, titlePaint)
        canvas.drawText("$timestampIso  |  $gpsText", 32f, top + 84f, metaPaint)
        canvas.drawText(imuText, 32f, top + 116f, metaPaint)
    }

    private fun saveBitmapToMediaStore(bitmap: Bitmap, filename: String): String {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, filename)
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/DISKOMLEK-AR")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }

        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("MediaStore insert returned null")

        resolver.openOutputStream(uri)?.use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        }

        return uri.toString()
    }

    // ==================== GLSurfaceView.Renderer ====================

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0.027f, 0.043f, 0.071f, 1.0f)
        backgroundRenderer.createOnGlThread()
        cameraTextureBound = false
        arSession?.let { session ->
            if (backgroundRenderer.textureId >= 0) {
                session.setCameraTextureName(backgroundRenderer.textureId)
                cameraTextureBound = true
            }
        }
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewportWidth = maxOf(1, width)
        viewportHeight = maxOf(1, height)
        displayGeometryChanged = true
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val session = arSession ?: return

        if (!cameraTextureBound && backgroundRenderer.textureId >= 0) {
            session.setCameraTextureName(backgroundRenderer.textureId)
            cameraTextureBound = true
        }

        if (displayGeometryChanged) {
            val rotation = getDisplayRotation()
            session.setDisplayGeometry(rotation, viewportWidth, viewportHeight)
            displayGeometryChanged = false
        }

        try {
            val frame = session.update()
            val camera = frame.camera

            // Render live ARCore camera background
            backgroundRenderer.draw(frame)

            val viewMatrix = FloatArray(16)
            val projMatrix = FloatArray(16)
            camera.getViewMatrix(viewMatrix, 0)
            camera.getProjectionMatrix(projMatrix, 0, 0.05f, 100.0f)

            val trackingStateStr = mapTrackingState(camera)
            val trackingMessage = mapTrackingMessage(camera)

            val centerHit = pickBestHit(frame.hitTest(viewportWidth / 2f, viewportHeight / 2f))
            val centerNormal = centerHit?.let { extractWorldNormal(it) }
            val centerDepthCm = centerHit?.let {
                distance3D(camera.pose.translation, it.hitPose.translation) * 100f
            }
            val surfaceAligned = centerNormal != null && abs(centerNormal[1]) > 0.15f

            if (isFrozen && frozenObjects.isNotEmpty()) {
                pendingCaliperEdit.getAndSet(null)?.let { edit ->
                    applyCaliperAdjustment(edit)
                }
                val nativeFrozen = buildNativeObjects(frozenObjects, frozenViewMatrix, frozenProjMatrix)
                overlayView?.updateFrameData(
                    nativeFrozen,
                    buildNativeManualSpan(frozenViewMatrix, frozenProjMatrix),
                    activeUnit,
                    pitchDeg,
                    rollDeg,
                    surfaceAligned,
                    true
                )
                maybeEmitTelemetry(
                    trackingStateStr,
                    trackingMessage,
                    centerNormal,
                    surfaceAligned,
                    centerDepthCm,
                    frozenObjects,
                    frozenViewMatrix,
                    frozenProjMatrix
                )
                return
            }

            pendingManualTap.getAndSet(null)?.let { tapNorm ->
                if (camera.trackingState == TrackingState.TRACKING) {
                    val tapPxX = tapNorm.x * viewportWidth
                    val tapPxY = tapNorm.y * viewportHeight
                    val hit = pickBestHit(frame.hitTest(tapPxX, tapPxY))
                    if (hit != null) {
                        val anchor = ManualAnchor(
                            id = ++manualPointCounter,
                            world = hit.hitPose.translation.copyOf(),
                            depthSource = classifyHitSource(hit)
                        )
                        if (manualAnchorA == null || manualAnchorB != null) {
                            manualAnchorA = anchor
                            manualAnchorB = null
                        } else {
                            manualAnchorB = anchor
                        }
                    }
                }
            }

            val now = System.currentTimeMillis()
            if (activeMode == "AUTO_MULTI_OBJECT" &&
                camera.trackingState == TrackingState.TRACKING &&
                !isMlKitBusy.get() &&
                (now - lastMlKitTimestampMs) >= ML_KIT_INTERVAL_MS
            ) {
                runMlKitOnFrame(frame)
            }

            val measuredObjects = if (camera.trackingState == TrackingState.TRACKING &&
                activeMode == "AUTO_MULTI_OBJECT"
            ) {
                resolveMlKitObjectsIn3D(frame, camera)
            } else {
                emptyList()
            }

            if (isFrozen && measuredObjects.isNotEmpty()) {
                frozenObjects = measuredObjects.toMutableList()
                System.arraycopy(viewMatrix, 0, frozenViewMatrix, 0, 16)
                System.arraycopy(projMatrix, 0, frozenProjMatrix, 0, 16)
            }

            val nativeObjects = buildNativeObjects(measuredObjects, viewMatrix, projMatrix)
            val nativeManual = buildNativeManualSpan(viewMatrix, projMatrix)

            overlayView?.updateFrameData(
                nativeObjects,
                nativeManual,
                activeUnit,
                pitchDeg,
                rollDeg,
                surfaceAligned,
                isFrozen
            )

            maybeEmitTelemetry(
                trackingStateStr,
                trackingMessage,
                centerNormal,
                surfaceAligned,
                centerDepthCm,
                measuredObjects,
                viewMatrix,
                projMatrix
            )
        } catch (e: Exception) {
            Log.e(TAG, "Frame pipeline error", e)
        }
    }

    private fun runMlKitOnFrame(frame: Frame) {
        val detector = objectDetector ?: return
        val mediaImage = try {
            frame.acquireCameraImage()
        } catch (_: NotYetAvailableException) {
            return
        } catch (e: Exception) {
            Log.w(TAG, "acquireCameraImage failed", e)
            return
        }

        isMlKitBusy.set(true)
        lastMlKitTimestampMs = System.currentTimeMillis()
        val rotationDeg = getCameraSensorRotationDegrees()

        val inputImage = InputImage.fromMediaImage(mediaImage, rotationDeg)
        val imgW = inputImage.width
        val imgH = inputImage.height

        detector.process(inputImage)
            .addOnSuccessListener { detected ->
                latestMlKitBatch.set(MlKitBatch(imgW, imgH, rotationDeg, detected))
            }
            .addOnFailureListener { e ->
                Log.w(TAG, "ML Kit detection error", e)
            }
            .addOnCompleteListener {
                mediaImage.close()
                isMlKitBusy.set(false)
            }
    }

    private fun resolveMlKitObjectsIn3D(
        frame: Frame,
        camera: Camera
    ): List<CachedMeasuredObject> {
        val batch = latestMlKitBatch.get() ?: return emptyList()
        if (batch.objects.isEmpty()) return emptyList()

        val camPos = camera.pose.translation
        val results = mutableListOf<CachedMeasuredObject>()

        for ((index, obj) in batch.objects.withIndex()) {
            val box = obj.boundingBox
            val imgCoords = floatArrayOf(
                box.centerX().toFloat(), box.centerY().toFloat(),
                box.left.toFloat(), box.centerY().toFloat(),
                box.right.toFloat(), box.centerY().toFloat(),
                box.centerX().toFloat(), box.top.toFloat(),
                box.centerX().toFloat(), box.bottom.toFloat(),
                box.left.toFloat(), box.top.toFloat(),
                box.right.toFloat(), box.top.toFloat(),
                box.right.toFloat(), box.bottom.toFloat(),
                box.left.toFloat(), box.bottom.toFloat()
            )
            val viewCoords = FloatArray(imgCoords.size)
            frame.transformCoordinates2d(
                Coordinates2d.IMAGE_PIXELS,
                imgCoords,
                Coordinates2d.VIEW,
                viewCoords
            )

            val cx = viewCoords[0]
            val cy = viewCoords[1]
            val centerHit = pickBestHit(frame.hitTest(cx, cy)) ?: continue

            val centerWorld = centerHit.hitPose.translation.copyOf()
            val planeNormal = extractWorldNormal(centerHit) ?: floatArrayOf(0f, 0f, 1f)
            val depthSource = classifyHitSource(centerHit)

            val viewMatrix = FloatArray(16)
            val projMatrix = FloatArray(16)
            camera.getViewMatrix(viewMatrix, 0)
            camera.getProjectionMatrix(projMatrix, 0, 0.05f, 100.0f)

            val tlWorld = resolveCornerWorld(frame, viewCoords[10], viewCoords[11], centerWorld, planeNormal, viewMatrix, projMatrix)
            val trWorld = resolveCornerWorld(frame, viewCoords[12], viewCoords[13], centerWorld, planeNormal, viewMatrix, projMatrix)
            val brWorld = resolveCornerWorld(frame, viewCoords[14], viewCoords[15], centerWorld, planeNormal, viewMatrix, projMatrix)
            val blWorld = resolveCornerWorld(frame, viewCoords[16], viewCoords[17], centerWorld, planeNormal, viewMatrix, projMatrix)

            val depthEstimateCm = estimateDepthExtentCm(frame, cx, cy)

            val primaryLabel = obj.labels.maxByOrNull { it.confidence }
            val labelText = primaryLabel?.text ?: "OBJECT"
            val confidence = primaryLabel?.confidence ?: 0f

            results.add(
                CachedMeasuredObject(
                    trackingId = obj.trackingId ?: (index + 1),
                    label = labelText,
                    confidence = confidence,
                    depthSource = depthSource,
                    topLeftWorld = tlWorld,
                    topRightWorld = trWorld,
                    bottomRightWorld = brWorld,
                    bottomLeftWorld = blWorld,
                    centerWorld = centerWorld,
                    depthCm = depthEstimateCm,
                    cameraPoseTranslation = camPos.copyOf()
                )
            )
        }
        return results
    }

    private fun resolveCornerWorld(
        frame: Frame,
        px: Float,
        py: Float,
        planePoint: FloatArray,
        planeNormal: FloatArray,
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ): FloatArray {
        val hit = pickBestHit(frame.hitTest(px, py))
        if (hit != null && (hit.trackable is DepthPoint || hit.trackable is Plane)) {
            return hit.hitPose.translation.copyOf()
        }
        return intersectScreenRayWithPlane(px, py, planePoint, planeNormal, viewMatrix, projMatrix)
            ?: planePoint.copyOf()
    }

    private fun intersectScreenRayWithPlane(
        px: Float,
        py: Float,
        planePoint: FloatArray,
        planeNormal: FloatArray,
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ): FloatArray? {
        val ndcX = (2.0f * px / viewportWidth) - 1.0f
        val ndcY = 1.0f - (2.0f * py / viewportHeight)

        val vp = FloatArray(16)
        val invVp = FloatArray(16)
        Matrix.multiplyMM(vp, 0, projMatrix, 0, viewMatrix, 0)
        if (!Matrix.invertM(invVp, 0, vp, 0)) return null

        val nearWorld = FloatArray(4)
        val farWorld = FloatArray(4)
        Matrix.multiplyMV(nearWorld, 0, invVp, 0, floatArrayOf(ndcX, ndcY, -1f, 1f), 0)
        Matrix.multiplyMV(farWorld, 0, invVp, 0, floatArrayOf(ndcX, ndcY, 1f, 1f), 0)

        if (nearWorld[3] == 0f || farWorld[3] == 0f) return null
        for (i in 0..2) {
            nearWorld[i] /= nearWorld[3]
            farWorld[i] /= farWorld[3]
        }

        val rayDir = floatArrayOf(
            farWorld[0] - nearWorld[0],
            farWorld[1] - nearWorld[1],
            farWorld[2] - nearWorld[2]
        )

        val denom = rayDir[0] * planeNormal[0] + rayDir[1] * planeNormal[1] + rayDir[2] * planeNormal[2]
        if (abs(denom) < 1e-5f) return null

        val diff = floatArrayOf(
            planePoint[0] - nearWorld[0],
            planePoint[1] - nearWorld[1],
            planePoint[2] - nearWorld[2]
        )
        val t = (diff[0] * planeNormal[0] + diff[1] * planeNormal[1] + diff[2] * planeNormal[2]) / denom
        if (t <= 0f) return null

        return floatArrayOf(
            nearWorld[0] + t * rayDir[0],
            nearWorld[1] + t * rayDir[1],
            nearWorld[2] + t * rayDir[2]
        )
    }

    private fun estimateDepthExtentCm(
        frame: Frame,
        cx: Float,
        cy: Float
    ): Float {
        if (!depthApiSupported) return 0f
        return try {
            frame.acquireDepthImage16Bits().use { depthImg ->
                val w = depthImg.width
                val h = depthImg.height
                val buf = depthImg.planes[0].buffer.asShortBuffer()
                val sx = ((cx / viewportWidth) * w).toInt().coerceIn(0, w - 1)
                val sy = ((cy / viewportHeight) * h).toInt().coerceIn(0, h - 1)
                val offset = maxOf(2, w / 20)
                val centerMm = buf.get(sy * w + sx).toInt() and 0xFFFF
                val sideMm = buf.get(sy * w + (sx + offset).coerceAtMost(w - 1)).toInt() and 0xFFFF
                if (centerMm == 0 || sideMm == 0) 0f else abs(sideMm - centerMm) / 10f
            }
        } catch (_: Exception) {
            0f
        }
    }

    private fun applyCaliperAdjustment(edit: CaliperAdjustment) {
        val target = frozenObjects.firstOrNull { it.trackingId == edit.trackingId } ?: return
        val px = edit.normX * viewportWidth
        val py = edit.normY * viewportHeight
        val planeNormal = floatArrayOf(0f, 0f, 1f)
        val worldPt = intersectScreenRayWithPlane(
            px, py, target.centerWorld, planeNormal, frozenViewMatrix, frozenProjMatrix
        ) ?: return

        when (edit.edge) {
            "left" -> {
                target.topLeftWorld[0] = worldPt[0]
                target.bottomLeftWorld[0] = worldPt[0]
            }
            "right" -> {
                target.topRightWorld[0] = worldPt[0]
                target.bottomRightWorld[0] = worldPt[0]
            }
            "top" -> {
                target.topLeftWorld[1] = worldPt[1]
                target.topRightWorld[1] = worldPt[1]
            }
            "bottom" -> {
                target.bottomLeftWorld[1] = worldPt[1]
                target.bottomRightWorld[1] = worldPt[1]
            }
        }
    }

    private fun buildNativeObjects(
        items: List<CachedMeasuredObject>,
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ): List<ARCoreOverlayView.NativeMeasuredObject> {
        return items.mapNotNull { obj ->
            val corners = listOf(
                projectWorldToNorm(obj.topLeftWorld, viewMatrix, projMatrix),
                projectWorldToNorm(obj.topRightWorld, viewMatrix, projMatrix),
                projectWorldToNorm(obj.bottomRightWorld, viewMatrix, projMatrix),
                projectWorldToNorm(obj.bottomLeftWorld, viewMatrix, projMatrix)
            )
            if (corners.any { it == null }) return@mapNotNull null

            val widthCm = distance3D(obj.topLeftWorld, obj.topRightWorld) * 100f
            val heightCm = distance3D(obj.topLeftWorld, obj.bottomLeftWorld) * 100f
            val distanceCm = distance3D(obj.cameraPoseTranslation, obj.centerWorld) * 100f

            val wTicks = generateProjectedTicks(obj.topLeftWorld, obj.topRightWorld, viewMatrix, projMatrix, true)
            val hTicks = generateProjectedTicks(obj.topLeftWorld, obj.bottomLeftWorld, viewMatrix, projMatrix, false)

            ARCoreOverlayView.NativeMeasuredObject(
                trackingId = obj.trackingId,
                label = obj.label,
                confidence = obj.confidence,
                locked = true,
                widthCm = widthCm,
                heightCm = heightCm,
                depthCm = obj.depthCm,
                distanceCm = distanceCm,
                surfaceAreaCm2 = widthCm * heightCm,
                cornersNorm = corners.filterNotNull(),
                widthTicks = wTicks,
                heightTicks = hTicks
            )
        }
    }

    private fun buildNativeManualSpan(
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ): ARCoreOverlayView.NativeManualSpan? {
        val a = manualAnchorA
        val b = manualAnchorB
        if (a == null && b == null) return null

        val aNorm = a?.let { projectWorldToNorm(it.world, viewMatrix, projMatrix) }
        val bNorm = b?.let { projectWorldToNorm(it.world, viewMatrix, projMatrix) }
        val distCm = if (a != null && b != null) distance3D(a.world, b.world) * 100f else null
        val ticks = if (a != null && b != null) {
            generateProjectedTicks(a.world, b.world, viewMatrix, projMatrix, true)
        } else {
            emptyList()
        }

        return ARCoreOverlayView.NativeManualSpan(aNorm, bNorm, distCm, ticks)
    }

    private fun generateProjectedTicks(
        startWorld: FloatArray,
        endWorld: FloatArray,
        viewMatrix: FloatArray,
        projMatrix: FloatArray,
        upwardNormal: Boolean
    ): List<ARCoreOverlayView.NativeTick> {
        val totalCm = distance3D(startWorld, endWorld) * 100f
        if (totalCm < 1f || totalCm > 1000f) return emptyList()

        val pStart = projectWorldToNorm(startWorld, viewMatrix, projMatrix) ?: return emptyList()
        val pEnd = projectWorldToNorm(endWorld, viewMatrix, projMatrix) ?: return emptyList()
        val dx = pEnd.x - pStart.x
        val dy = pEnd.y - pStart.y
        val len = hypot(dx.toDouble(), dy.toDouble()).toFloat().coerceAtLeast(1e-5f)
        val nx = if (upwardNormal) dy / len else -dy / len
        val ny = if (upwardNormal) -dx / len else dx / len

        val ticks = mutableListOf<ARCoreOverlayView.NativeTick>()
        val maxCm = ceil(totalCm).toInt()
        for (cm in 0..maxCm) {
            val t = (cm / totalCm).coerceIn(0f, 1f)
            val wx = startWorld[0] + (endWorld[0] - startWorld[0]) * t
            val wy = startWorld[1] + (endWorld[1] - startWorld[1]) * t
            val wz = startWorld[2] + (endWorld[2] - startWorld[2]) * t
            val proj = projectWorldToNorm(floatArrayOf(wx, wy, wz), viewMatrix, projMatrix) ?: continue
            ticks.add(
                ARCoreOverlayView.NativeTick(
                    xNorm = proj.x,
                    yNorm = proj.y,
                    nx = nx,
                    ny = ny,
                    cmValue = cm,
                    isMajor = cm % 5 == 0
                )
            )
        }
        return ticks
    }

    private fun projectWorldToNorm(
        world: FloatArray,
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ): PointF? {
        val vp = FloatArray(16)
        Matrix.multiplyMM(vp, 0, projMatrix, 0, viewMatrix, 0)
        val clip = FloatArray(4)
        Matrix.multiplyMV(clip, 0, vp, 0, floatArrayOf(world[0], world[1], world[2], 1f), 0)
        if (clip[3] <= 0.001f) return null
        val ndcX = clip[0] / clip[3]
        val ndcY = clip[1] / clip[3]
        return PointF((ndcX + 1f) * 0.5f, (1f - ndcY) * 0.5f)
    }

    private fun maybeEmitTelemetry(
        trackingState: String,
        trackingMessage: String,
        surfaceNormal: FloatArray?,
        surfaceAligned: Boolean,
        centerDepthCm: Float?,
        objects: List<CachedMeasuredObject>,
        viewMatrix: FloatArray,
        projMatrix: FloatArray
    ) {
        val now = System.currentTimeMillis()
        if ((now - lastJsEmitTimestampMs) < JS_EMIT_INTERVAL_MS) return
        lastJsEmitTimestampMs = now

        val payload = JSObject().apply {
            put("timestampMs", now)
            put("trackingState", trackingState)
            put("trackingMessage", trackingMessage)
            put("pitchDeg", pitchDeg.toDouble())
            put("rollDeg", rollDeg.toDouble())
            put("yawDeg", yawDeg.toDouble())
            put("surfaceAligned", surfaceAligned)
            put("centerDepthCm", centerDepthCm?.toDouble())
            put("frozen", isFrozen)

            surfaceNormal?.let { n ->
                put("surfaceNormal", JSObject().apply {
                    put("x", n[0].toDouble())
                    put("y", n[1].toDouble())
                    put("z", n[2].toDouble())
                })
            }

            lastKnownLocation?.let { loc ->
                put("gps", JSObject().apply {
                    put("latitude", loc.latitude)
                    put("longitude", loc.longitude)
                    put("altitudeM", if (loc.hasAltitude()) loc.altitude else null)
                    put("accuracyM", loc.accuracy.toDouble())
                })
            }

            val objArray = JSArray()
            for (item in buildNativeObjects(objects, viewMatrix, projMatrix)) {
                val src = objects.firstOrNull { it.trackingId == item.trackingId } ?: continue
                objArray.put(JSObject().apply {
                    put("trackingId", item.trackingId)
                    put("label", item.label)
                    put("confidence", item.confidence.toDouble())
                    put("locked", item.locked)
                    put("depthSource", src.depthSource)
                    put("worldCenter", JSObject().apply {
                        put("x", src.centerWorld[0].toDouble())
                        put("y", src.centerWorld[1].toDouble())
                        put("z", src.centerWorld[2].toDouble())
                    })
                    put("worldDimensions", JSObject().apply {
                        put("widthCm", item.widthCm.toDouble())
                        put("heightCm", item.heightCm.toDouble())
                        put("depthCm", item.depthCm.toDouble())
                        put("distanceCm", item.distanceCm.toDouble())
                        put("surfaceAreaCm2", item.surfaceAreaCm2.toDouble())
                    })
                    put("screenCorners", JSArray().apply {
                        item.cornersNorm.forEach { c ->
                            put(JSObject().apply {
                                put("x", c.x.toDouble())
                                put("y", c.y.toDouble())
                            })
                        }
                    })
                    put("widthTicks", ticksToJson(item.widthTicks))
                    put("heightTicks", ticksToJson(item.heightTicks))
                })
            }
            put("objects", objArray)
            put("manualSpan", buildManualSpanJson(viewMatrix, projMatrix))
        }

        notifyListeners("telemetryFrame", payload)
    }

    private fun buildManualSpanJson(viewMatrix: FloatArray?, projMatrix: FloatArray?): JSObject {
        val a = manualAnchorA
        val b = manualAnchorB
        val span = if (viewMatrix != null && projMatrix != null) {
            buildNativeManualSpan(viewMatrix, projMatrix)
        } else {
            null
        }
        return JSObject().apply {
            put("pointA", if (a != null && span?.pointANorm != null) JSObject().apply {
                put("id", a.id)
                put("depthSource", a.depthSource)
                put("screen", JSObject().apply {
                    put("x", span.pointANorm.x.toDouble())
                    put("y", span.pointANorm.y.toDouble())
                })
                put("world", JSObject().apply {
                    put("x", a.world[0].toDouble())
                    put("y", a.world[1].toDouble())
                    put("z", a.world[2].toDouble())
                })
            } else null)
            put("pointB", if (b != null && span?.pointBNorm != null) JSObject().apply {
                put("id", b.id)
                put("depthSource", b.depthSource)
                put("screen", JSObject().apply {
                    put("x", span.pointBNorm.x.toDouble())
                    put("y", span.pointBNorm.y.toDouble())
                })
                put("world", JSObject().apply {
                    put("x", b.world[0].toDouble())
                    put("y", b.world[1].toDouble())
                    put("z", b.world[2].toDouble())
                })
            } else null)
            put("distanceCm", span?.distanceCm?.toDouble())
            put("ticks", ticksToJson(span?.ticks ?: emptyList()))
        }
    }

    private fun ticksToJson(ticks: List<ARCoreOverlayView.NativeTick>): JSArray {
        val arr = JSArray()
        for (t in ticks) {
            arr.put(JSObject().apply {
                put("pos", JSObject().apply {
                    put("x", t.xNorm.toDouble())
                    put("y", t.yNorm.toDouble())
                })
                put("normal", JSObject().apply {
                    put("x", t.nx.toDouble())
                    put("y", t.ny.toDouble())
                })
                put("cmValue", t.cmValue)
                put("isMajor", t.isMajor)
            })
        }
        return arr
    }

    // ==================== Utilities & Hardware Sensors ====================

    private fun pickBestHit(hits: List<HitResult>): HitResult? {
        return hits.firstOrNull { it.trackable is DepthPoint }
            ?: hits.firstOrNull { hit ->
                val trackable = hit.trackable
                trackable is Plane && trackable.isPoseInPolygon(hit.hitPose)
            }
            ?: hits.firstOrNull { it.trackable is Point }
            ?: hits.firstOrNull { it.trackable is InstantPlacementPoint }
    }

    private fun classifyHitSource(hit: HitResult): String {
        return when (hit.trackable) {
            is DepthPoint -> "DEPTH_API"
            is Plane -> "PLANE_HIT"
            else -> "FEATURE_POINT"
        }
    }

    private fun extractWorldNormal(hit: HitResult): FloatArray? {
        val trackable = hit.trackable
        return if (trackable is Plane) {
            hit.hitPose.yAxis
        } else {
            hit.hitPose.zAxis
        }
    }

    private fun distance3D(a: FloatArray, b: FloatArray): Float {
        val dx = a[0] - b[0]
        val dy = a[1] - b[1]
        val dz = a[2] - b[2]
        return sqrt(dx * dx + dy * dy + dz * dz)
    }

    private fun mapTrackingState(camera: Camera): String {
        return when (camera.trackingState) {
            TrackingState.TRACKING -> "TRACKING"
            TrackingState.PAUSED -> {
                if (camera.trackingFailureReason == TrackingFailureReason.INSUFFICIENT_LIGHT) {
                    "INSUFFICIENT_LIGHT"
                } else {
                    "SEARCHING"
                }
            }
            TrackingState.STOPPED -> "PAUSED"
        }
    }

    private fun mapTrackingMessage(camera: Camera): String {
        return when (camera.trackingState) {
            TrackingState.TRACKING -> "ARCORE LOCKED"
            TrackingState.PAUSED -> when (camera.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "INSUFFICIENT LIGHT"
                TrackingFailureReason.EXCESSIVE_MOTION -> "REDUCE MOTION"
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "SCAN TEXTURED SURFACE"
                else -> "SEARCHING SURFACES"
            }
            TrackingState.STOPPED -> "TRACKING PAUSED"
        }
    }

    private fun getDisplayRotation(): Int {
        val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        @Suppress("DEPRECATION")
        return wm.defaultDisplay?.rotation ?: Surface.ROTATION_0
    }

    private fun getCameraSensorRotationDegrees(): Int {
        val displayRotation = when (getDisplayRotation()) {
            Surface.ROTATION_0 -> 0
            Surface.ROTATION_90 -> 90
            Surface.ROTATION_180 -> 180
            Surface.ROTATION_270 -> 270
            else -> 0
        }
        return try {
            val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = cm.cameraIdList.firstOrNull { id ->
                cm.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING) ==
                    CameraCharacteristics.LENS_FACING_BACK
            } ?: cm.cameraIdList.firstOrNull()
            val sensorOrientation = cameraId?.let {
                cm.getCameraCharacteristics(it).get(CameraCharacteristics.SENSOR_ORIENTATION)
            } ?: 90
            (sensorOrientation - displayRotation + 360) % 360
        } catch (_: Exception) {
            (90 - displayRotation + 360) % 360
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type == Sensor.TYPE_ROTATION_VECTOR) {
            SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
            SensorManager.getOrientation(rotationMatrix, orientationAngles)
            yawDeg = Math.toDegrees(orientationAngles[0].toDouble()).toFloat()
            pitchDeg = Math.toDegrees(orientationAngles[1].toDouble()).toFloat()
            rollDeg = Math.toDegrees(orientationAngles[2].toDouble()).toFloat()
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onLocationChanged(location: Location) {
        lastKnownLocation = location
    }

    override fun handleOnResume() {
        super.handleOnResume()
        val pending = pendingStartCall
        if (pending != null && getPermissionState("camera") == PermissionState.GRANTED) {
            pendingStartCall = null
            initializeArCoreAndViews(pending)
            return
        }
        if (sessionActive) {
            arSession?.resume()
            glSurfaceView?.onResume()
            startHardwareSensors()
        }
    }

    override fun handleOnPause() {
        super.handleOnPause()
        sensorManager?.unregisterListener(this)
        locationManager?.removeUpdates(this)
        glSurfaceView?.onPause()
        arSession?.pause()
    }

    override fun handleOnDestroy() {
        super.handleOnDestroy()
        sessionActive = false
        sensorManager?.unregisterListener(this)
        locationManager?.removeUpdates(this)
        objectDetector?.close()
        arSession?.close()
        pluginScope.cancel()
    }
}
