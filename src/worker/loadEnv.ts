import { listEnvFiles } from '@/lib/config/envFiles'

for (const file of listEnvFiles(process.env.NODE_ENV)) {
  try {
    process.loadEnvFile(file)
  } catch {}
}
