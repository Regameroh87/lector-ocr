package expo.modules.widgetcaja

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/** El micrófono de Caja en la pantalla de inicio. Un widget no puede grabar: abre Papelito ya grabando. */
class WidgetCaja : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    // Con el paquete puesto: Papelito Dev y Papelito usan el mismo esquema y Android preguntaría cuál abrir.
    val abrir = Intent(Intent.ACTION_VIEW, Uri.parse("lectorocr://grabar"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val alTocar = PendingIntent.getActivity(context, 0, abrir, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val vista = RemoteViews(context.packageName, R.layout.widget_caja)
    vista.setOnClickPendingIntent(R.id.widget_caja, alTocar)
    ids.forEach { manager.updateAppWidget(it, vista) }
  }
}
