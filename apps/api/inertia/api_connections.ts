export type ApiSummary = {
  id: string
  name: string
  description: string | null
  docsUrl: string
  createdAt: string
}

export type ApiConnectionView = {
  sandboxUrl: string
  sandboxHost: string
  usable: boolean
  headerNames: string[]
  updatedAt: string
}

export type ApiListItem = ApiSummary & {
  connection: ApiConnectionView | null
}
