const DEFAULT_NODE_ENV = 'development'
const TEST_NODE_ENV = 'test'
const LOCAL_ENV_FILE = '.env.local'
const BASE_ENV_FILE = '.env'

export function listEnvFiles(nodeEnv: string | undefined): string[] {
  const mode = nodeEnv || DEFAULT_NODE_ENV
  const files = [`.env.${mode}.local`]
  if (mode !== TEST_NODE_ENV) files.push(LOCAL_ENV_FILE)
  files.push(`.env.${mode}`, BASE_ENV_FILE)
  return files
}
