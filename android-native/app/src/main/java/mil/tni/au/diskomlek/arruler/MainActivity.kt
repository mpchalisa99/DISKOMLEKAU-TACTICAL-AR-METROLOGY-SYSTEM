package mil.tni.au.diskomlek.arruler

import android.graphics.Color
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ARRulerPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Ensure Capacitor WebView background is transparent so the ARCore
        // GLSurfaceView and ARCoreOverlayView remain visible underneath the HUD.
        bridge?.webView?.apply {
            setBackgroundColor(Color.TRANSPARENT)
        }
    }
}
