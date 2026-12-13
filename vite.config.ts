import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Respaldo automático (solo en tu computadora, mientras corre el servidor de desarrollo):
 * la app manda el binder completo después de cada cambio y aquí se guarda en
 * respaldos/autoguardado.json. La versión anterior queda en autoguardado-anterior.json.
 */
function autosave(): Plugin {
  const dir = path.resolve(process.cwd(), 'respaldos')
  const file = path.join(dir, 'autoguardado.json')
  const prev = path.join(dir, 'autoguardado-anterior.json')
  return {
    name: 'virtual-binder-autosave',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__autosave', (req, res) => {
        if (req.method === 'GET') {
          if (!fs.existsSync(file)) {
            res.statusCode = 404
            return res.end()
          }
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          return fs.createReadStream(file).pipe(res)
        }
        if (req.method === 'POST') {
          const chunks: Buffer[] = []
          req.on('data', (c: Buffer) => chunks.push(c))
          req.on('end', () => {
            try {
              const body = Buffer.concat(chunks).toString('utf8')
              const data = JSON.parse(body)
              // Nunca se guarda un binder vacío encima de uno con contenido.
              if (data.app !== 'virtual-binder' || !Array.isArray(data.pages) || data.pages.length === 0) {
                res.statusCode = 400
                return res.end('vacío')
              }
              fs.mkdirSync(dir, { recursive: true })
              const tmp = file + '.tmp'
              fs.writeFileSync(tmp, body)
              if (fs.existsSync(file)) fs.copyFileSync(file, prev)
              fs.renameSync(tmp, file)
              res.statusCode = 204
              res.end()
            } catch (e) {
              res.statusCode = 500
              res.end(String(e))
            }
          })
          return
        }
        res.statusCode = 405
        res.end()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), autosave()],
  // respaldos/ lo escribe el autoguardado: si Vite lo vigilara, recargaría la página cada vez que se guarda.
  server: { port: 5173, watch: { ignored: ['**/respaldos/**'] } },
})
