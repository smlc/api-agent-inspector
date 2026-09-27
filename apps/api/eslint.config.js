import { configApp } from '@adonisjs/eslint-config'
import { react } from '@adonisjs/eslint-config/react'
import boundaries from 'eslint-plugin-boundaries'
import { boundaryPlugin, httpClientPackages } from './eslint-rules/boundary.mjs'

const boundaryElements = [
  { type: 'controller', pattern: 'app/controllers/**' },
  { type: 'service', pattern: 'app/services/**' },
  { type: 'model', pattern: 'app/models/**' },
  { type: 'validator', pattern: 'app/validators/**' },
  { type: 'middleware', pattern: 'app/middleware/**' },
  { type: 'client', pattern: 'app/clients/**' },
]

export default configApp(
  ...react,

  {
    plugins: { boundaries },
    settings: {
      'boundaries/elements': boundaryElements,
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          policies: [
            {
              from: { element: { type: 'service' } },
              disallow: {
                to: {
                  element: { types: { anyOf: ['controller', 'middleware'] } },
                  module: { origin: 'external', source: '@adonisjs/core/http' },
                },
              },
              message:
                'Services (app/services) must not depend on the HTTP layer (controllers, middleware, @adonisjs/core/http) — services take and return plain data.',
            },
            {
              from: { element: { type: '!client' } },
              disallow: {
                to: {
                  module: { origin: 'external', sources: httpClientPackages },
                },
              },
              message:
                'Only adapters in app/clients may import HTTP client packages. Define a port (abstract class/interface) in app/clients, bind an adapter in providers/, and depend on the port so it can be swapped in tests.',
            },
          ],
        },
      ],
    },
  },

  {
    files: ['app/services/**'],
    plugins: { boundary: boundaryPlugin },
    rules: {
      'boundary/no-http-in-services': 'error',
      'boundary/no-http-client-in-services': 'error',
    },
  },

  {
    files: ['app/controllers/**'],
    plugins: { boundary: boundaryPlugin },
    rules: {
      'boundary/no-db-transaction-in-controllers': 'error',
    },
  }
)
