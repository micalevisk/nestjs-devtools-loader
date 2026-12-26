# `nestjs-devtools-loader`

[![npm version](https://img.shields.io/npm/v/nestjs-devtools-loader.svg)](https://www.npmjs.com/package/nestjs-devtools-loader)
[![npm downloads](https://img.shields.io/npm/dt/nestjs-devtools-loader.svg)](https://www.npmjs.com/package/nestjs-devtools-loader)
[![CI](https://github.com/micalevisk/nestjs-devtools-loader/actions/workflows/ci.yml/badge.svg)](https://github.com/micalevisk/nestjs-devtools-loader/actions/workflows/ci.yml)

A helper package to easily enable/disable [NestJS Devtools](https://docs.nestjs.com/devtools/overview) integration!

### What it does

1. Add `snapshot` to `true` for `NestFactory.create` call
2. Import `DevtoolsModule.register({ http: true, port: 8000 })` into the module passed to the `NestFactory.create` call if it was not imported already

that reduces the amount of boilerplate code you would have to write and  
also allows us to not import that `DevtoolsModule` with no effort.

### Install

You must have `@nestjs/core` (v9.3 or greater), `@nestjs/devtools-integration` and `reflect-metadata` installed!

```bash
npm install --save-dev nestjs-devtools-loader
```

### Compatibility

Every combination below is exercised on CI by [`test/compat.mjs`](./test/compat.mjs):

| `@nestjs/core` | `@nestjs/devtools-integration` | `reflect-metadata` | Node.js |
| --- | --- | --- | --- |
| v9.3+ | `^0.2.1` | `^0.1.12` | 18+ |
| v10 | `^0.2.1` | `^0.2` | 18+ |
| v11 | `^0.2.1` | `^0.2` | 20+ |
| v12 | `^12` | `^0.2` | 20.19+ |

Two constraints come from outside this package:

- `@nestjs/common@9` peer-depends on `reflect-metadata@^0.1.12`, so on NestJS v9 you cannot use `reflect-metadata@0.2`
- `@nestjs/devtools-integration@12` is ESM-only, so NestJS v12 needs Node.js `>= 20.19` (or `>= 22.12`) for this CommonJS loader to `require` it

### Usage

#### Via preload module

You need to supply the `--require nestjs-devtools-loader/register` option to `node`  
With NestJS's CLI, you can do:

```bash
nest start --exec "node -r nestjs-devtools-loader/register"
#                       ^~ an alias to --require
```

If you want to change the default options that are supplied to `DevtoolsModule.register()`, use the environment variable: `NESTJS_DEVTOOLS_LOADER` like this:

```
NESTJS_DEVTOOLS_LOADER='{"http":true,"port":3001}'
```

#### Programmatically

```ts
import { loader } from 'nestjs-devtools-loader'
// ...
// Before calling `NestFactory.create()`:
loader({ http: true, port: 8000 })
```

#### Disable

If you want to disable the loader while still injecting it into your app, set the environment variable `NESTJS_DEVTOOLS_LOADER_DISABLED` to `"true"`

#### Debug

If the env. var. `DEBUG` contains the string `"nestjs-devtools-loader"` like:  
`DEBUG=nestjs-devtools-loader`  
you'll see if the loader was injected or not.

### Development

Run the compatibility suite against one NestJS major (packs this repo, installs the tarball into a temp project, then boots an app for every `NestFactory.create` call shape):

```bash
npm run test:compat -- 11
```
