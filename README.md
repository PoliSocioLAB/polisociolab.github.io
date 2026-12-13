# polisociolab.github.io

Página raíz de **PoliSocioLAB** (Facultad de Ciencias Políticas y Sociología, Universidad de Granada) para ocupar `https://polisociolab.github.io/` con acceso directo al portal de reservas (`https://polisociolab.github.io/reservas/`).

## Qué incluye

- **Cartograma geométrico de Andalucía (`Canvas 2D` a 60 fps):** las 8 provincias andaluzas con áreas matemáticamente exactas que se transforman de forma continua con el cursor entre dos lecturas reales:
  - **Población (Sociología):** cifras oficiales del INE a 1 de enero de 2025 (**8.676.713 habitantes**).
  - **Parlamento de Andalucía (Ciencia Política):** distribución oficial de los **109 escaños** por circunscripción provincial (Sevilla 18, Málaga 17, Cádiz 15, Granada 13, Córdoba 12, Almería 12, Huelva 11 y Jaén 11).
  - Cada provincia muestra sus escaños reales como módulos internos y, al deslizar hacia el Parlamento o situar el cursor sobre ella, compara su contorno demográfico frente a su peso representativo (desde **48.981 hab./escaño** en Huelva hasta **109.870** en Sevilla).
- **Página 404 compartida (`404.html`, `404.css`, `404.js`):** en el mismo estilo arquitectónico con un `404` modular reactivo al cursor y mensajes adaptados al contexto de la ruta (`/reservas/...`, errores comunes o raíz), usando rutas absolutas para funcionar a cualquier profundidad de URL.
- **Seguridad coherente con el origen compartido:** sin dependencias ni CDNs externos, tipografía `Schibsted Grotesk` autoalojada, cero `innerHTML` y política estricta `Content-Security-Policy` con `require-trusted-types-for 'script'`.
- **Accesibilidad:** navegación completa por teclado (`←` Población, `→` Parlamento, `Espacio` alternar), control visible `Pausar`/`Reanudar`, respeto a `prefers-reduced-motion` y modo `forced-colors`.

## Prueba local

```bash
python3 -m http.server 8080
```

Abrir `http://localhost:8080`.

## Publicación en GitHub Pages

1. Crea el repositorio `polisociolab/polisociolab.github.io` en la organización `polisociolab`.
2. Sube el contenido de esta carpeta a la rama `main`.
3. En **Settings → Pages**, selecciona **GitHub Actions** (usa `.github/workflows/deploy-pages.yml`) o **Deploy from a branch** (`main` / `/ (root)`).
4. Quedará publicado en `https://polisociolab.github.io/` sin afectar a `https://polisociolab.github.io/reservas/`.
