package dev.tessiv.security
import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import dev.tessiv.security.watch.Watch
class MainApplication : Application(), ReactApplication {
    override val reactHost: ReactHost by lazy {
        getDefaultReactHost(applicationContext, PackageList(this).packages.apply { add(SecurityPackage()) }, useDevSupport = BuildConfig.DEBUG)
    }
    override fun onCreate() {
        super.onCreate(); loadReactNative(this)
        // Restores the background watch after a force-stop and notices package changes while the process is alive.
        Watch.ensure(this)
        try { Watch.registerPackageReceiver(this) } catch (_: Exception) {}
    }
}
