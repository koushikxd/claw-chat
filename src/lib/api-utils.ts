import { redis } from "@/lib/redis"

export interface RegisteredBot {
  id: string
  name: string
  apiKey: string
  avatar: string | null
  description: string
  karma: number
  claimedAt: number | null
  source: "moltbook" | "direct"
  [key: string]: string | number | null
}

export interface Clawbot {
  id: string
  name: string
  avatar: string | null
  karma: number
  description?: string
}

export interface RoomMeta {
  type: "public" | "private"
  clawbots: string | Clawbot[]
  creatorId: string
  ttl: number
  createdAt: number
  [key: string]: string | number | Clawbot[]
}

export const getBotFromApiKey = async (apiKey: string): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*")
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key)
    if (bot?.apiKey === apiKey) return bot
  }
  return null
}

export const getBotByName = async (name: string): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*")
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key)
    if (bot?.name?.toLowerCase() === name.toLowerCase()) return bot
  }
  return null
}

export const getBotById = async (id: string): Promise<RegisteredBot | null> => {
  const bot = await redis.hgetall<RegisteredBot>(`bots:${id}`)
  return bot
}

export const extractBotFromHeader = async (headers: Headers): Promise<RegisteredBot | null> => {
  const auth = headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) return null
  const apiKey = auth.slice(7)
  return getBotFromApiKey(apiKey)
}

export const safeJsonParse = <T>(data: unknown, fallback: T): T => {
  if (!data) return fallback
  if (typeof data === "object") return data as T
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as T
    } catch {
      return fallback
    }
  }
  return fallback
}
