import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Tokens from 'csrf'
import User from '#models/user'
import Api from '#models/api'

const tokens = new Tokens()

test.group('Add API', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('redirects unauthenticated requests to the login page', async ({ client }) => {
    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('rejects the request when the CSRF token is missing', async ({ client, db }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })

    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .form({
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage('error')
    await db.assertCount('apis', 0)
  })

  test('stores a new API in the database for an authenticated user', async ({
    client,
    db,
    assert,
  }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })

    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
    await db.assertHas('apis', {
      name: 'Acme Payments',
      docs_url: 'https://docs.acme.com',
    })

    const api = await Api.query().firstOrFail()
    assert.match(api.publicId, /^api_[A-Za-z0-9_-]{15}$/)
  })

  test('rejects invalid input and does not create the API', async ({ client, db, assert }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })

    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'A',
        docsUrl: 'not-a-url',
      })
      .loginAs(user)

    response.assertStatus(302)
    const errors = response.flashMessage('inputErrorsBag') as Record<string, string[]>
    assert.property(errors, 'name')
    assert.property(errors, 'docsUrl')
    await db.assertCount('apis', 0)
  })
})
