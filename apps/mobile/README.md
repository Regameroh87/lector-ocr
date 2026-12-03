# Lector OCR — app móvil

App en Expo para escanear facturas, tickets y remitos y extraer sus datos con la API de `apps/web`. Guía completa en [AGENTS.md](AGENTS.md).

```bash
cp .env.example .env.local   # completar la clave pública de Clerk
npm install                  # desde la raíz del monorepo
npm run dev:web              # desde la raíz: levanta la API en :3000
npx expo run:ios             # desde apps/mobile: compila y abre en el simulador
```

El simulador no tiene cámara: para probar, usar "Elegir fotos".
