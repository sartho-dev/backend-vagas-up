// Serviço opcional de produção. Cada execução abre e fecha seu próprio pool.
const { spawn } = require('node:child_process')
const { resolve } = require('node:path')
let encerrando = false
let timer
function programar() {
  const processo = spawn(process.execPath, [resolve(__dirname, '../dist/src/modules/public/sendAlerts.js')], { stdio: 'inherit' })
  processo.on('error', () => console.error('Não foi possível executar o processo de alertas.'))
  processo.on('close', codigo => {
    if (codigo !== 0) console.error('Rotina de alertas terminou com código', codigo)
    if (!encerrando) timer = setTimeout(programar, 15 * 60 * 1000)
  })
}
for (const sinal of ['SIGINT','SIGTERM']) process.on(sinal, () => {
  encerrando = true
  clearTimeout(timer)
})
programar()
