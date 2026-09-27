import { configApp } from '@adonisjs/eslint-config'
import { react } from '@adonisjs/eslint-config/react'
import boundaries from 'eslint-plugin-boundaries'
import { boundaryPlugin } from './eslint-rules/boundary.mjs'

const boundaryElements = [
  { type: 'controller', pattern: 'app/controllers/**' },
  { type: 'service', pattern: 'app/services/**' },
  { type: 'model', pattern: 'app/models/**' },
  { type: 'validator', pattern: 'app/validators/**' },
  { type: 'middleware', pattern: 'app/middleware/**' },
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
