package com.josprox.astrossh

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity: TauriActivity() {
    private lateinit var platform: Main
    override fun onCreate(savedInstanceState: Bundle?) {
        platform = Main(this)
        super.onCreate(savedInstanceState)
    }
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        webView.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        val content = findViewById<View>(android.R.id.content)
        ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
            val padding = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(padding.left,padding.top,padding.right,padding.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(content)
        onBackPressedDispatcher.addCallback(this,object:OnBackPressedCallback(true){
            override fun handleOnBackPressed(){
                webView.evaluateJavascript("window.ferroBack?.()",null)
            }
        })
    }
    @Deprecated("Activity result compatibility")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        platform.documents.result(requestCode,resultCode,data)
    }
    override fun onDestroy(){
        platform.destroy()
        super.onDestroy()
    }
}
