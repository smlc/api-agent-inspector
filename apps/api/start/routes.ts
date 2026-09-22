/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import Api from '#models/api'
import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

router.on('/').renderInertia('home', {}).as('home')

router.get('/dashboard', ({ response }) => response.redirect('/dashboard/overview'))

router
  .group(() => {
    router.get('signup', [controllers.NewAccount, 'create'])
    router.post('signup', [controllers.NewAccount, 'store'])

    router.get('login', [controllers.Session, 'create'])
    router.post('login', [controllers.Session, 'store'])
  })
  .use(middleware.guest())

router
  .group(() => {
    router.post('logout', [controllers.Session, 'destroy'])
    router.post('dashboard/apis', [controllers.Apis, 'store']).as('dashboard.apis.store')
    router
      .post('dashboard/evaluations', [controllers.Evaluations, 'store'])
      .as('dashboard.evaluations.store')

    router
      .post('api/v1/evaluations', [controllers.Evaluations, 'apiStore'])
      .as('api.v1.evaluations.store')

    router
      .get('dashboard/evaluations/new', [controllers.Evaluations, 'create'])
      .as('dashboard.evaluations.new')

    router
      .on('/dashboard/overview')
      .setHandler(async ({ inertia }) => {
        const api = await Api.query().orderBy('createdAt', 'desc').first()
        return inertia.render('dashboard/overview', {
          api: api ? { name: api.name, docsUrl: api.docsUrl } : null,
          hasEvaluations: false,
        })
      })
      .as('dashboard.overview')
  })
  .use(middleware.auth())
