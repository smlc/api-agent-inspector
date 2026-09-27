import env from '#start/env'

export default {
  workerUrl: env.get('DISPATCH_WORKER_URL'),
  serviceToken: env.get('DISPATCH_SERVICE_TOKEN'),
}
