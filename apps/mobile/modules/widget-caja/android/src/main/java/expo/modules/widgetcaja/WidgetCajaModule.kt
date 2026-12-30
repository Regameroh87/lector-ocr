package expo.modules.widgetcaja

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Para ofrecer el widget desde la app, sin que haya que buscarlo en la lista de widgets del teléfono. */
class WidgetCajaModule : Module() {
  private val contexto: Context?
    get() = appContext.reactContext

  override fun definition() = ModuleDefinition {
    Name("WidgetCaja")

    Function("sePuedePedir") {
      contexto?.let { AppWidgetManager.getInstance(it).isRequestPinAppWidgetSupported } ?: false
    }

    Function("puesto") {
      contexto?.let { AppWidgetManager.getInstance(it).getAppWidgetIds(ComponentName(it, WidgetCaja::class.java)).isNotEmpty() } ?: false
    }

    Function("pedir") {
      contexto?.let { AppWidgetManager.getInstance(it).requestPinAppWidget(ComponentName(it, WidgetCaja::class.java), null, null) } ?: false
    }
  }
}
