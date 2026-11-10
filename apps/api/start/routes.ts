/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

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
    router.get('dashboard/apis', [controllers.Apis, 'index']).as('dashboard.apis.index')
    router.get('dashboard/apis/:id', [controllers.Apis, 'show']).as('dashboard.apis.show')
    router
      .get('dashboard/apis/:id/connection', [controllers.ApiConnections, 'show'])
      .as('dashboard.apis.connection')
    router
      .put('dashboard/apis/:id/connection', [controllers.ApiConnections, 'update'])
      .as('dashboard.apis.connection.update')
    router
      .delete('dashboard/apis/:id/connection', [controllers.ApiConnections, 'destroy'])
      .as('dashboard.apis.connection.destroy')
    router
      .get('dashboard/agents', [controllers.AgentProfiles, 'index'])
      .as('dashboard.agents.index')
    router
      .get('dashboard/agents/models', [controllers.AgentProfiles, 'models'])
      .as('dashboard.agents.models')
    router
      .get('dashboard/agents/new', [controllers.AgentProfiles, 'create'])
      .as('dashboard.agents.new')
    router
      .post('dashboard/agents', [controllers.AgentProfiles, 'store'])
      .as('dashboard.agents.store')
    router
      .post('dashboard/agents/test-connection', [controllers.AgentProfiles, 'testConnection'])
      .as('dashboard.agents.test-connection')
    router
      .post('dashboard/agents/:id/test-connection', [
        controllers.AgentProfiles,
        'testSavedConnection',
      ])
      .as('dashboard.agents.test-saved-connection')
    router
      .get('dashboard/agents/:id/edit', [controllers.AgentProfiles, 'edit'])
      .as('dashboard.agents.edit')
    router
      .put('dashboard/agents/:id', [controllers.AgentProfiles, 'update'])
      .as('dashboard.agents.update')
    router
      .post('dashboard/agents/:id/default', [controllers.AgentProfiles, 'setDefault'])
      .as('dashboard.agents.default')
    router
      .delete('dashboard/agents/:id', [controllers.AgentProfiles, 'destroy'])
      .as('dashboard.agents.destroy')
    router
      .post('dashboard/evaluations', [controllers.Evaluations, 'store'])
      .as('dashboard.evaluations.store')

    router
      .post('api/v1/evaluations', [controllers.Evaluations, 'apiStore'])
      .as('api.v1.evaluations.store')

    router
      .get('dashboard/evaluations/new', [controllers.Evaluations, 'create'])
      .as('dashboard.evaluations.new')

    router.get('dashboard/overview', [controllers.Evaluations, 'overview']).as('dashboard.overview')

    router
      .get('dashboard/evaluations', [controllers.Evaluations, 'index'])
      .as('dashboard.evaluations.index')
  })
  .use(middleware.auth())
  .use(middleware.tenant())
