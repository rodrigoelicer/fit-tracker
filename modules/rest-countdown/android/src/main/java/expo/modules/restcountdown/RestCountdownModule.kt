package expo.modules.restcountdown

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Notificación con la cuenta regresiva del descanso, para verla desde otra app, con el teléfono
 * bloqueado o en la isla de HyperOS. La mantiene al día `RestCountdownService` mientras dura el
 * descanso. Si Android no deja iniciar el servicio, se publica una sola vez con un cronómetro que
 * dibuja el sistema. El aviso de "descanso terminado" es otra notificación, la de expo-notifications.
 */
class RestCountdownModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RestCountdown")

    // endsAt en milisegundos desde 1970, como Date.now() en JS. Llamarla de nuevo la reemplaza.
    Function("show") { endsAt: Double, label: String?, text: String?, color: String? ->
      show(CountdownState(endsAt.toLong(), label, text, parseColor(color)))
    }

    Function("hide") {
      hide()
    }
  }

  private fun show(state: CountdownState) {
    if (state.endsAt <= System.currentTimeMillis()) {
      hide()
      return
    }
    try {
      val intent = RestCountdownService.intent(context, state)
      RestCountdownService.running = true
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    } catch (error: RuntimeException) {
      RestCountdownService.running = false
      // Por ejemplo, ForegroundServiceStartNotAllowedException si la app ya no está al frente.
      Log.w(TAG, "Could not start the rest countdown service; showing a static countdown", error)
      postStatic(state)
    }
  }

  private fun postStatic(state: CountdownState) {
    try {
      RestCountdownNotification.manager(context)?.notify(
        RestCountdownNotification.NOTIFICATION_ID,
        RestCountdownNotification.build(context, state, remainingMs = null),
      )
    } catch (error: SecurityException) {
      // Sin permiso de notificaciones no hay nada que mostrar; el descanso sigue en la app.
      Log.w(TAG, "Could not post the rest countdown", error)
    }
  }

  private fun hide() {
    if (RestCountdownService.running) {
      try {
        context.startService(RestCountdownService.stopIntent(context))
      } catch (error: RuntimeException) {
        context.stopService(Intent(context, RestCountdownService::class.java))
      }
    }
    RestCountdownNotification.manager(context)?.cancel(RestCountdownNotification.NOTIFICATION_ID)
  }

  private fun parseColor(value: String?): Int? =
    value?.let {
      try {
        Color.parseColor(it)
      } catch (error: IllegalArgumentException) {
        Log.w(TAG, "Invalid color $it", error)
        null
      }
    }

  companion object {
    private const val TAG = "RestCountdown"
  }
}
