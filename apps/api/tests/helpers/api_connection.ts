import type Api from '#models/api'
import ApiConnectionService from '#services/api_connection_service'

export function connectApi(api: Api) {
  return new ApiConnectionService().save(api.publicId, {
    sandboxUrl: 'https://sandbox.acme.com',
    connectionHeaders: [{ name: 'Authorization', value: 'Bearer sk_test_synthetic_connection' }],
  })
}
