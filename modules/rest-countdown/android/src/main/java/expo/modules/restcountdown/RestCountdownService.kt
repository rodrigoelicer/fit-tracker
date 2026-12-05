package expo.modules.restcountdown

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * Servicio en primer plano que vive solo mientras dura el descanso. Vuelve a publicar la
 * notificación cada vez que cambia el segundo, con el tiempo en el título, porque la isla de
 * HyperOS muestra el título y no el cronómetro. Sin el servicio, Android congela la app en segundo
 * plano y el título dejaría de cambiar. Se detiene solo al llegar a cero.
 */
class RestCountdownService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var state: CountdownState? = null
  private val tick = Runnable { render() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Las órdenes llegan en el orden en que se mandaron: un "stop" justo después de un "show" llega
    // cuando el "show" ya llamó a startForeground, como exige Android.
    val next = if (intent?.action == ACTION_STOP) null else intent?.let(::stateFrom)
    if (next == null) {
      stopNow()
      return START_NOT_STICKY
    }
    state = next
    // Android exige llamar a startForeground poco después de startForegroundService, siempre.
    val notification = RestCountdownNotification.build(this, next, next.endsAt - System.currentTimeMillis())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        RestCountdownNotification.NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
      )
    } else {
      startForeground(RestCountdownNotification.NOTIFICATION_ID, notification)
    }
    handler.removeCallbacks(tick)
    render()
    // Si el sistema lo mata no se reinicia: el aviso de fin del descanso no depende de él.
    return START_NOT_STICKY
  }

  private fun render() {
    val current = state ?: return stopNow()
    val remaining = current.endsAt - System.currentTimeMillis()
    if (remaining <= 0) return stopNow()
    RestCountdownNotification.manager(this)?.notify(
      RestCountdownNotification.NOTIFICATION_ID,
      RestCountdownNotification.build(this, current, remaining),
    )
    // El próximo cambio de segundo (el tiempo se muestra redondeado hacia arriba), con un margen.
    val untilNextSecond = remaining % 1000
    handler.postDelayed(tick, (if (untilNextSecond == 0L) 1000L else untilNextSecond) + 20)
  }

  private fun stopNow() {
    handler.removeCallbacks(tick)
    state = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  override fun onDestroy() {
    running = false
    handler.removeCallbacks(tick)
    RestCountdownNotification.manager(this)?.cancel(RestCountdownNotification.NOTIFICATION_ID)
    super.onDestroy()
  }

  companion object {
    private const val ACTION_STOP = "expo.modules.restcountdown.STOP"
    private const val EXTRA_ENDS_AT = "endsAt"
    private const val EXTRA_LABEL = "label"
    private const val EXTRA_TEXT = "text"
    private const val EXTRA_COLOR = "color"

    /** true desde que se pide iniciarlo hasta que termina. La escribe el módulo (hilo de JS) y el servicio. */
    @Volatile
    var running = false

    fun stopIntent(context: Context): Intent =
      Intent(context, RestCountdownService::class.java).setAction(ACTION_STOP)

    fun intent(context: Context, state: CountdownState): Intent =
      Intent(context, RestCountdownService::class.java).apply {
        putExtra(EXTRA_ENDS_AT, state.endsAt)
        putExtra(EXTRA_LABEL, state.label)
        putExtra(EXTRA_TEXT, state.text)
        state.color?.let { putExtra(EXTRA_COLOR, it) }
      }

    private fun stateFrom(intent: Intent): CountdownState? {
      val endsAt = intent.getLongExtra(EXTRA_ENDS_AT, 0L)
      if (endsAt <= 0L) return null
      return CountdownState(
        endsAt = endsAt,
        label = intent.getStringExtra(EXTRA_LABEL),
        text = intent.getStringExtra(EXTRA_TEXT),
        color = if (intent.hasExtra(EXTRA_COLOR)) intent.getIntExtra(EXTRA_COLOR, 0) else null,
      )
    }
  }
}
