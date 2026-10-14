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
