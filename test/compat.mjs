import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const testDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(testDir, '..')
const supportedVersions = JSON.parse(readFileSync(join(testDir, 'supported-versions.json'), 'utf8'))
const manifest = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))

const nestMajor = process.argv[2] || process.env.NEST_MAJOR
if (!nestMajor || !supportedVersions[nestMajor]) {
  console.error(`usage: node test/compat.mjs <${Object.keys(supportedVersions).join('|')}>`)
  process.exit(64)
}

const versions = supportedVersions[nestMajor]
const appPort = 3000
const devtoolsPort = 8000
const customDevtoolsPort = 8123

const CASES = ['module-only', 'module+adapter', 'module+options', 'module+adapter+options']

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function setupProject() {
  const projectDir = mkdtempSync(join(tmpdir(), `nestjs-devtools-loader-compat-v${nestMajor}-`))
  execFileSync(npm, ['pack', '--pack-destination', projectDir], { cwd: repoRoot, stdio: 'inherit' })
  // `npm pack --json` changes shape between a direct run and `npm run`, so derive the name instead
  const tarball = `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`

  writeFileSync(
    join(projectDir, 'package.json'),
    JSON.stringify(
      {
        name: `compat-nest-${nestMajor}`,
        private: true,
        version: '1.0.0',
        dependencies: {
          '@nestjs/common': versions.nest,
          '@nestjs/core': versions.nest,
          '@nestjs/platform-express': versions.nest,
          '@nestjs/platform-fastify': versions.nest,
          '@nestjs/devtools-integration': versions.devtools,
          'reflect-metadata': versions['reflect-metadata'],
          'nestjs-devtools-loader': `file:./${tarball}`,
        },
      },
      null,
      2,
    ),
  )

  copyFileSync(join(testDir, 'fixtures', 'app.cjs'), join(projectDir, 'app.cjs'))

  execFileSync(npm, ['install', '--no-audit', '--no-fund'], { cwd: projectDir, stdio: 'inherit' })

  return projectDir
}

function runApp(projectDir, { testCase, env = {}, preload = true }) {
  const args = preload ? ['-r', 'nestjs-devtools-loader/register', 'app.cjs'] : ['app.cjs']
  const proc = spawnSync(process.execPath, args, {
    cwd: projectDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      CASE: testCase,
      APP_PORT: String(appPort),
      DEVTOOLS_PROBE_PORT: String(devtoolsPort),
      DEBUG: 'nestjs-devtools-loader',
      ...env,
    },
  })

  const resultLine = (proc.stdout || '').split('\n').find((line) => line.startsWith('RESULT '))
  if (!resultLine) {
    return { error: `no RESULT line (exit=${proc.status})`, stdout: proc.stdout, stderr: proc.stderr }
  }
  return JSON.parse(resultLine.slice('RESULT '.length))
}

const failures = []

function check(name, result, expected) {
  const problems = Object.entries(expected)
    .filter(([key, value]) => result[key] !== value)
    .map(([key, value]) => `${key}: expected ${JSON.stringify(value)}, got ${JSON.stringify(result[key])}`)

  if (result.error || result.fatal) problems.push(result.error || result.fatal)

  if (problems.length > 0) {
    failures.push(`${name}\n    ${problems.join('\n    ')}`)
    console.log(`  FAIL  ${name}`)
    if (result.stderr) console.log(result.stderr)
  } else {
    console.log(`  ok    ${name}`)
  }
}

console.log(`\n== @nestjs/core ${versions.nest} + @nestjs/devtools-integration ${versions.devtools} on node ${process.version} ==`)

const projectDir = setupProject()
const installed = (pkg) =>
  JSON.parse(readFileSync(join(projectDir, 'node_modules', pkg, 'package.json'), 'utf8')).version
console.log(
  `resolved: @nestjs/core@${installed('@nestjs/core')} @nestjs/devtools-integration@${installed('@nestjs/devtools-integration')} reflect-metadata@${installed('reflect-metadata')}\n`,
)

for (const testCase of CASES) {
  check(`inject on create(${testCase})`, runApp(projectDir, { testCase }), {
    devtoolsImported: true,
    devtoolsPortOpen: true,
  })
}

check(
  'honours NESTJS_DEVTOOLS_LOADER port',
  runApp(projectDir, {
    testCase: 'module-only',
    env: {
      NESTJS_DEVTOOLS_LOADER: JSON.stringify({ http: true, port: customDevtoolsPort }),
      DEVTOOLS_PROBE_PORT: String(customDevtoolsPort),
    },
  }),
  { devtoolsImported: true, devtoolsPortOpen: true },
)

check(
  'honours NESTJS_DEVTOOLS_LOADER_DISABLED',
  runApp(projectDir, { testCase: 'module-only', env: { NESTJS_DEVTOOLS_LOADER_DISABLED: 'true' } }),
  { devtoolsImported: false, devtoolsPortOpen: false, graphNodes: 0 },
)

check('no-op without the preload', runApp(projectDir, { testCase: 'module-only', preload: false }), {
  devtoolsImported: false,
  devtoolsPortOpen: false,
  graphNodes: 0,
})

for (const testCase of CASES) {
  const result = runApp(projectDir, { testCase })
  const ok = typeof result.graphNodes === 'number' && result.graphNodes > 0
  if (!ok) failures.push(`snapshot enabled on create(${testCase})\n    graphNodes: ${result.graphNodes}`)
  console.log(`  ${ok ? 'ok   ' : 'FAIL '} snapshot enabled on create(${testCase}) (${result.graphNodes} nodes)`)
}

console.log()
if (failures.length > 0) {
  console.error(`FAILED (${failures.length}):\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`PASSED - nest v${nestMajor} on node ${process.version}`)
