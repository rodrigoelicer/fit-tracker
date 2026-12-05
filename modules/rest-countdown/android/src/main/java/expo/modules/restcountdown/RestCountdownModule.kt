package expo.modules.restcountdown

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Notificación con la cuenta regresiva del descanso, para verla desde otra app o con el teléfono
 * bloqueado. La cuenta la dibuja y la actualiza el propio sistema (cronómetro hacia atrás hasta
 * `endsAt`), así que la app no necesita seguir corriendo. Al llegar a cero el sistema la quita; el
 * aviso de "descanso terminado" es otra notificación, la que programa expo-notifications.
 */
class RestCountdownModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RestCountdown")

    // endsAt en milisegundos desde 1970, como Date.now() en JS.
    Function("show") { endsAt: Double, title: String, text: String?, color: String? ->
      show(endsAt.toLong(), title, text, color)
    }

    Function("hide") {
      hide()
    }
  }

  private fun manager(): NotificationManager? =
    context.getSystemService(NotificationManager::class.java)

  private fun hide() {
    manager()?.cancel(NOTIFICATION_ID)
  }

  private fun show(endsAt: Long, title: String, text: String?, color: String?) {
    val manager = manager() ?: return
    val remaining = endsAt - System.currentTimeMillis()
    if (remaining <= 0) {
      hide()
      return
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      ensureChannel(manager)
      Notification.Builder(context, CHANNEL_ID).setTimeoutAfter(remaining)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context).setPriority(Notification.PRIORITY_LOW)
    }

    builder
      .setSmallIcon(R.drawable.rest_countdown_icon)
      .setContentTitle(title)
      .setContentText(text)
      .setWhen(endsAt)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      // Pide mostrarla como "actualización en vivo" (Android 16.1+): una pastilla con la cuenta en la
      // barra de estado. Es la misma clave que pone setRequestPromotedOngoing; donde no existe se ignora.
      .addExtras(Bundle().apply { putBoolean(EXTRA_REQUEST_PROMOTED_ONGOING, true) })

    openAppIntent()?.let { builder.setContentIntent(it) }
    color?.let { value ->
      try {
        builder.setColor(Color.parseColor(value))
      } catch (error: IllegalArgumentException) {
        Log.w(TAG, "Invalid color $value", error)
      }
    }

    try {
      manager.notify(NOTIFICATION_ID, builder.build())
    } catch (error: SecurityException) {
      // Sin permiso de notificaciones no hay nada que mostrar; el descanso sigue en la app.
      Log.w(TAG, "Could not post the rest countdown", error)
    }
  }

  private fun ensureChannel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    // Importancia baja: sin sonido ni ventana emergente. El aviso al terminar va por el canal "Rest".
    val channel = NotificationChannel(CHANNEL_ID, "Rest countdown", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Shows the time left in the rest between sets."
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  /** Tocarla trae la app al frente, como tocar su ícono. */
  private fun openAppIntent(): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  companion object {
    private const val TAG = "RestCountdown"
    private const val CHANNEL_ID = "rest-countdown"
    private const val NOTIFICATION_ID = 4210
    private const val EXTRA_REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"
  }
}
