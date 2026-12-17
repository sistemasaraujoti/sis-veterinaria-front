# sis-veterinaria-front

Front-end del sistema de **ventas, caja e inventario** con **facturación electrónica SUNAT (Perú)**.
Aplicación **Angular 21** (componentes *standalone*, carga diferida de rutas) con **Bootstrap 5**, tema claro/oscuro y consumo de una API REST vía HTTP.

> Backend (.NET, microservicios): [sis-veterinaria-backend](https://github.com/sistemasaraujoti/sis-veterinaria-backend)

## Módulos

| Módulo | Contenido |
|---|---|
| Autenticación | Inicio de sesión y guard de rutas. |
| Dashboard | Indicadores y gráficos de ventas y caja. |
| Ventas | Registro de ventas, estado SUNAT y cambios de prenda. |
| Caja | Caja del día, movimientos por medio de pago e historial de cajas. |
| Productos e inventario | Artículos, entradas y salidas de stock. |
| Mantenimiento | Categorías, tallas, materiales, paleta de colores y permisos por perfil. |
| Clientes y proveedores | Altas, edición y habilitación. |
| Reportes | Ventas, inventario y caja (con filtros por periodo, usuario, producto y medio de pago). |
| Configuración | Datos de la empresa y comprobantes con sus series. |

## Estructura

```
src/app
├── core/        servicios HTTP, guard de autenticación y utilidades
├── layout/      header, sidebar, footer y layout principal
├── shared/      componentes reutilizables (filtros, hoja de reporte, tema…)
└── features/    un directorio por módulo funcional
```

## Requisitos

- Node.js 20.19 o superior y npm 10
- El backend en ejecución (por defecto en `http://localhost:6200/api`)

## Puesta en marcha

```bash
npm ci
npm start          # http://localhost:4200
```

La URL de la API se define en [`src/environments/environment.ts`](src/environments/environment.ts) (`apiUrl`).

## Scripts

| Comando | Acción |
|---|---|
| `npm start` | Servidor de desarrollo con recarga. |
| `npm run build` | Compilación de producción en `dist/`. |
| `npm test` | Pruebas unitarias. |

## Licencia

[MIT](LICENSE)
