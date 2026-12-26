// @ts-check
require('reflect-metadata')
const net = require('node:net')
const { Module } = require('@nestjs/common')
const core = require('@nestjs/core')
const { DevtoolsModule } = require('@nestjs/devtools-integration')

const testCase = process.env.CASE || 'module-only'
const appPort = Number(process.env.APP_PORT || 3000)
const devtoolsPort = Number(process.env.DEVTOOLS_PROBE_PORT || 8000)

class AppModule {}
Module({})(AppModule)

/** @type {Record<string, unknown>} */
const result = {}

const watchdog = setTimeout(() => {
  report({ fatal: 'TIMEOUT' })
  process.exit(2)
}, 90_000)

/** @param {Record<string, unknown>} extra */
function report(extra) {
  console.log('RESULT ' + JSON.stringify({ case: testCase, ...result, ...extra }))
}

/** @param {number} port */
const isPortOpen = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    socket.setTimeout(5_000)
    socket.on('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
    socket.on('timeout', () => {
      socket.destroy()
      resolve(false)
    })
  })

function createApp() {
  switch (testCase) {
    case 'module-only':
      return core.NestFactory.create(AppModule)
    case 'module+adapter': {
      const { FastifyAdapter } = require('@nestjs/platform-fastify')
      return core.NestFactory.create(AppModule, new FastifyAdapter())
    }
    case 'module+options':
      return core.NestFactory.create(AppModule, { logger: false })
    case 'module+adapter+options': {
      const { FastifyAdapter } = require('@nestjs/platform-fastify')
      return core.NestFactory.create(AppModule, new FastifyAdapter(), { logger: false })
    }
    default:
      throw new Error(`unknown case: ${testCase}`)
  }
}

async function main() {
  const app = await createApp()

  const imports = Reflect.getMetadata('imports', AppModule) || []
  result.devtoolsImported = imports.some(
    (importedModule) =>
      typeof importedModule === 'object' && importedModule && importedModule.module === DevtoolsModule,
  )

  // A populated graph proves `snapshot: true` reached NestFactory.create
  try {
    result.graphNodes = Object.keys(app.get(core.SerializedGraph).toJSON().nodes || {}).length
  } catch (err) {
    result.graphNodes = `ERR:${err.message}`
  }

  await app.listen(appPort, '127.0.0.1')
  result.devtoolsPortOpen = await isPortOpen(devtoolsPort)
  await app.close()

  clearTimeout(watchdog)
  report({})
  process.exit(0)
}

main().catch((err) => {
  clearTimeout(watchdog)
  report({ fatal: err?.stack || String(err) })
  process.exit(1)
})
