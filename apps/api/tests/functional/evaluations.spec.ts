import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import User from '#models/user'
import Api from '#models/api'

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) {
    throw new Error('Inertia page payload not found in response')
  }
  return JSON.parse(match[1]) as Record<string, any>
}

test.group('Evaluation setup page', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('redirects unauthenticated requests to the login page', async ({ client }) => {
    const response = await client.get('/dashboard/evaluations/new').redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('redirects to the overview page when no API exists', async ({ client }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })

    const response = await client.get('/dashboard/evaluations/new').redirects(0).loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
  })

  test('renders the evaluation setup page with the API context', async ({ client, assert }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })
    await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })

    const response = await client.get('/dashboard/evaluations/new').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/evaluations/new')
    assert.equal(page.props.api.name, 'Acme Payments')
    assert.equal(page.props.api.docsUrl, 'https://docs.acme.com')
  })

  test('uses the most recently created API for the setup page', async ({ client, assert }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })
    await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    await Api.create({ name: 'Acme Search', docsUrl: 'https://search.acme.com' })

    const response = await client.get('/dashboard/evaluations/new').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.props.api.name, 'Acme Search')
  })
})
