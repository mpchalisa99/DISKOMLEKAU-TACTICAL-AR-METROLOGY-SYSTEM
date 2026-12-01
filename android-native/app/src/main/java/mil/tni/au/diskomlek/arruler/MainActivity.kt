package mil.tni.au.diskomlek.arruler

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.ViewGroup
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ARRulerPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Ensure Window, parent container, and Capacitor WebView are all transparent
        // so the underlying ARCore GLSurfaceView camera feed is visible.
        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window.decorView.setBackgroundColor(Color.TRANSPARENT)

        bridge?.webView?.apply {
            setBackgroundColor(Color.TRANSPARENT)
            (parent as? ViewGroup)?.setBackgroundColor(Color.TRANSPARENT)
        }
    }
}
