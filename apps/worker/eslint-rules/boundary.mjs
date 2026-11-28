export const workerPorts = [
  'EvaluationRunRepository',
  'ArtifactStore',
  'ExecutionEnvironment',
  'SecureCredentialInjector',
  'EvaluationCredentialProvider',
  'RunExecutor',
]

export const boundaryPlugin = {
  rules: {
    'no-artifact-store-access': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Forbid reaching an artifact store outside artifact_collection',
        },
        schema: [],
        messages: {
          access:
            'Reach artifact stores only through storeArtifacts or collectWorkspaceArtifacts in src/run/artifact_collection.ts. A direct store access skips the sanitizer and the lease fence.',
        },
      },
      create(context) {
        const report = (node) => context.report({ node, messageId: 'access' })
        return {
          MemberExpression(node) {
            const property = node.property
            const named = node.computed
              ? property.type === 'Literal' && property.value === 'store'
              : property.type === 'Identifier' && property.name === 'store'
            if (named) {
              report(node)
            }
          },
          ObjectPattern(node) {
            for (const property of node.properties) {
              if (
                property.type === 'Property' &&
                !property.computed &&
                property.key.type === 'Identifier' &&
                property.key.name === 'store'
              ) {
                report(property)
              }
            }
          },
        }
      },
    },
    'no-port-reimplementation-in-tests': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Forbid re-implementing a worker port inside a test',
        },
        schema: [],
        messages: {
          port: 'Tests must not re-implement "{{name}}". Reuse the shared double in src/testing/ and configure it (constructor options, recorded state, or an injected behaviour) instead of declaring another port implementation.',
        },
      },
      create(context) {
        const report = (node) => {
          for (const implemented of node.implements ?? []) {
            const expression = implemented.expression
            const name =
              expression.type === 'Identifier'
                ? expression.name
                : expression.type === 'MemberExpression' &&
                    !expression.computed &&
                    expression.property.type === 'Identifier'
                  ? expression.property.name
                  : undefined
            if (name !== undefined && workerPorts.includes(name)) {
              context.report({ node: implemented, messageId: 'port', data: { name } })
            }
          }
        }
        return {
          ClassDeclaration: report,
          ClassExpression: report,
        }
      },
    },
  },
}
