export const boundaryPlugin = {
  rules: {
    'no-db-transaction-in-controllers': {
      meta: {
        type: 'problem',
        docs: { description: 'Forbid db.transaction() in controllers' },
        schema: [],
        messages: {
          transaction:
            'db.transaction() is not allowed in controllers (app/controllers). Move multi-model writes and transactions into a service (app/services).',
        },
      },
      create(context) {
        return {
          CallExpression(node) {
            const callee = node.callee
            if (
              callee.type === 'MemberExpression' &&
              !callee.computed &&
              callee.object.type === 'Identifier' &&
              callee.object.name === 'db' &&
              callee.property.type === 'Identifier' &&
              callee.property.name === 'transaction'
            ) {
              context.report({ node, messageId: 'transaction' })
            }
          },
        }
      },
    },
    'no-http-in-services': {
      meta: {
        type: 'problem',
        docs: { description: 'Forbid importing the HTTP layer in services' },
        schema: [],
        messages: {
          httpImport:
            'Services (app/services) must not import from "{{source}}" — services take and return plain data; HTTP concerns (HttpContext, request/response/session/inertia) belong in controllers (app/controllers).',
        },
      },
      create(context) {
        const httpSources = new Set([
          '@adonisjs/core/http',
          '@adonisjs/inertia/main',
          '#controllers/*',
          '#middleware/*',
        ])
        return {
          ImportDeclaration(node) {
            const source = node.source.value
            const isWildcard = source.startsWith('#controllers/') || source.startsWith('#middleware/')
            if (httpSources.has(source) || isWildcard) {
              context.report({ node, messageId: 'httpImport', data: { source } })
            }
          },
        }
      },
    },
  },
}
