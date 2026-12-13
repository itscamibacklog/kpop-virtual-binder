# K-pop Virtual Binder 💗

![K-pop Virtual Binder](docs/portada.png)

**Un binder virtual para tus photocards de K-pop.** Es para **cualquier grupo y cualquier idol**: elige tu portada, sube las photocards de tu artista favorito, decora cada hoja con stickers, pasa las hojas como en un binder de verdad y exporta un video para mostrarlo.

Gratis, sin cuentas y sin servidor: **tus fotos nunca salen de tu dispositivo.**

> Proyecto hecho por una fan, por diversión y para aprender a crear productos digitales. **No está afiliado a ningún grupo, agencia ni artista de K-pop.** Los nombres y las imágenes que subas son tuyos y se quedan en tu navegador.

## Qué puedes hacer

- **Elegir tu portada:** clásica (cuero), osito o perrito de peluche en 3D, con el color y el título que quieras.
- **Subir tus photocards:** toca un bolsillo vacío, elige la foto (o arrástrala o pégala con Ctrl + V) y recórtala a la medida.
- **Decorar:** más de 600 stickers PNG en tres estilos (Cherry Coquette, Pink & Green Kawaii, Pink Aesthetic) y tus propias fotos y stickers. Muévelos, escálalos y gíralos.
- **Pasar las hojas:** giro 3D curvo, con sonido de papel. La tapa interior tiene bolsillos y espacio para fotitos.
- **Añadir o quitar hojas** cuando lo necesites.
- **Exportar un video** del recorrido, vertical (9:16) u horizontal (16:9), con sonido, listo para reels y TikTok. También una imagen y una copia de respaldo.
- **Instalarla en el celular** como app y usarla sin conexión.

## ⚠️ Tus datos se guardan solo en tu navegador

Para cuidar tu privacidad, esta app **no tiene cuentas ni servidor**: tu binder vive en el almacenamiento de tu navegador (IndexedDB). Eso significa que:

- Si **borras los datos del navegador** (historial, cookies y datos de sitios), **pierdes tu binder**.
- Si usas una **ventana privada o incógnito**, se borra al cerrarla.
- Si **desinstalas** el navegador o la app, o **cambias de teléfono o computadora**, tu binder no viaja contigo.
- Tampoco se sincroniza entre dispositivos.

**Cómo protegerlo:** entra a 📤 → **Exportar respaldo** y guarda el archivo `.json` donde quieras (tu Drive, tu correo). Para recuperarlo, entra a 📤 → **Importar respaldo**. Importar reemplaza el binder que tengas en ese momento, así que haz un respaldo antes.

## Hecho con

Vite · React 18 · TypeScript · Tailwind CSS v4 · Dexie (IndexedDB) · dnd-kit · react-easy-crop · Three.js · html-to-image. El video se arma en tu navegador con WebCodecs (H.264/AAC) y un empaquetador MP4 propio (`src/lib/mp4.ts`).

## Correrlo en tu computadora

Necesitas Node.js 20 o superior.

```bash
npm install
npm run dev       # servidor de desarrollo en http://localhost:5173
npm run build     # compila a dist/
npm run preview   # prueba la versión compilada
```

## Licencia

El **código** se publica bajo licencia [MIT](LICENSE): puedes usarlo, copiarlo y modificarlo, conservando el aviso de copyright.

Los **stickers** de `public/deco/` son de uso libre. Algunos muestran marcas o personajes de terceros (por ejemplo Hello Kitty, My Melody, Coca-Cola, Spider-Man, Canon o Kewpie): pertenecen a sus respectivos dueños y aparecen solo como decoración, sin ninguna relación con ellos. Si eres titular de algún derecho o tienes dudas sobre un sticker y quieres que se retire, abre un *issue* y se quita.

---

## English summary

**K-pop Virtual Binder** is a free, account-less web app (PWA) to build a virtual photocard binder for **any K-pop group or idol**: pick a cover, add your own photocards, decorate pages with 600+ stickers, flip pages with a 3D page-turn animation and export a vertical or horizontal video tour. Everything is stored locally in your browser (IndexedDB): your photos never leave your device. **If you clear your browser data you will lose your binder**, so use 📤 → *Export backup* regularly. A fan-made hobby project, not affiliated with any K-pop group, agency or artist. Code under MIT; stickers are free to use.
