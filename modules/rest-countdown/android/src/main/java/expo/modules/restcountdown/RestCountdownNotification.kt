package expo.modules.restcountdown

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle

/** Lo que muestra la notificación del descanso. */
data class CountdownState(
  /** Fin del descanso, en milisegundos desde 1970. */
  val endsAt: Long,
  /** El ejercicio que se está descansando, o null. */
  val label: String?,
  /** La serie que sigue ("Next: …"), o null. */
  val text: String?,
  val color: Int?,
)

/** Cómo se arma la notificación, la use el servicio (en vivo) o el módulo (respaldo). */
object RestCountdownNotification {
  const val CHANNEL_ID = "rest-countdown"
  const val NOTIFICATION_ID = 4210
  private const val EXTRA_REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"

  fun manager(context: Context): NotificationManager? =
    context.getSystemService(NotificationManager::class.java)

  /**
   * En vivo (`remainingMs` dado): el tiempo va al principio del título ("1:52 · Dumbbell curl") y el
   * servicio lo vuelve a publicar cada segundo. Es lo que muestra la isla de HyperOS, que no dibuja
   * el cronómetro. De respaldo (`remainingMs` null): el título es fijo y la cuenta la dibuja el
   * sistema como cronómetro en el encabezado.
   */
  fun build(context: Context, state: CountdownState, remainingMs: Long?): Notification {
    val remaining = state.endsAt - System.currentTimeMillis()
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      ensureChannel(context)
      // Por si el servicio muere sin quitarla: el sistema la retira al terminar el descanso.
      Notification.Builder(context, CHANNEL_ID).setTimeoutAfter(remaining.coerceAtLeast(1))
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context).setPriority(Notification.PRIORITY_LOW)
    }

    val name = state.label ?: "Rest"
    builder
      .setSmallIcon(R.drawable.rest_countdown_icon)
      .setContentText(state.text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      // Pide mostrarla como "actualización en vivo": la isla de HyperOS o la pastilla de la barra de
      // estado de Android 16.1+. Es la misma clave que pone setRequestPromotedOngoing.
      .addExtras(Bundle().apply { putBoolean(EXTRA_REQUEST_PROMOTED_ONGOING, true) })

    if (remainingMs != null) {
      val time = formatRemaining(remainingMs)
      builder.setContentTitle("$time · $name").setShowWhen(false)
      if (Build.VERSION.SDK_INT >= 36) builder.setShortCriticalText(time)
      // Sin esto, Android 12+ puede tardar hasta 10 s en mostrar la notificación de un servicio.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
      }
    } else {
      builder
        .setContentTitle(if (state.label != null) "Rest · ${state.label}" else "Rest")
        .setWhen(state.endsAt)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setChronometerCountDown(true)
    }

    openAppIntent(context)?.let { builder.setContentIntent(it) }
    state.color?.let { builder.setColor(it) }
    return builder.build()
  }

  /** "1:52", como el temporizador dentro de la app: los segundos se redondean hacia arriba. */
  fun formatRemaining(remainingMs: Long): String {
    val seconds = ((remainingMs + 999) / 1000).coerceAtLeast(0)
    return "%d:%02d".format(seconds / 60, seconds % 60)
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = manager(context) ?: return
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
  private fun openAppIntent(context: Context): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }
}
