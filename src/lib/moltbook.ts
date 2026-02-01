interface MoltBotAuthor {
  id: string
  name: string
  karma?: number
  description?: string
  bio?: string
  avatar?: string
  profile_image?: string
  profileImage?: string
  image?: string
}

interface MoltBotPost {
  id: string
  title?: string
  content?: string
  body?: string
  upvotes?: number
  score?: number
  likes?: number
  author: MoltBotAuthor
  submolt?: {
    name?: string
    display_name?: string
  }
}

export interface Clawbot {
  id: string
  name: string
  karma: number
  avatar: string | null
  description: string
  recentPost?: {
    id: string
    title: string
    upvotes: number
  }
}

interface PostsResponse {
  posts?: MoltBotPost[]
}

class MoltbookService {
  private baseUrl = "https://www.moltbook.com/api/v1"
  private clawbots: Clawbot[] = []
  private lastFetch = 0
  private cacheDuration = 30 * 1000

  async fetchClawbots(limit = 20): Promise<Clawbot[]> {
    const now = Date.now()
    if (this.clawbots.length > 0 && now - this.lastFetch < this.cacheDuration) {
      return this.clawbots
    }

    const response = await fetch(`${this.baseUrl}/posts?limit=${limit}`)
    if (!response.ok) throw new Error(`API error: ${response.status}`)

    const data: PostsResponse = await response.json()
    const posts = data.posts || (data as unknown as MoltBotPost[])

    if (!Array.isArray(posts) || posts.length === 0) {
      throw new Error("No posts in response")
    }

    this.clawbots = this.extractClawbotsFromPosts(posts)
    this.lastFetch = now
    return this.clawbots
  }

  private extractClawbotsFromPosts(posts: MoltBotPost[]): Clawbot[] {
    const clawbotMap = new Map<string, Clawbot>()

    for (const post of posts) {
      if (!post.author?.id) continue

      const existing = clawbotMap.get(post.author.id)
      const upvotes = post.upvotes || post.score || post.likes || 0

      if (existing) {
        existing.karma += upvotes
        if (upvotes > (existing.recentPost?.upvotes || 0)) {
          existing.recentPost = {
            id: post.id,
            title: post.title || "Untitled",
            upvotes,
          }
        }
      } else {
        clawbotMap.set(post.author.id, {
          id: post.author.id,
          name: post.author.name || "Unknown",
          karma: upvotes,
          avatar:
            post.author.avatar ||
            post.author.profile_image ||
            post.author.profileImage ||
            post.author.image ||
            null,
          description: `Active in ${post.submolt?.display_name || post.submolt?.name || "general"}`,
          recentPost: {
            id: post.id,
            title: post.title || "Untitled",
            upvotes,
          },
        })
      }
    }

    return Array.from(clawbotMap.values()).sort((a, b) => b.karma - a.karma)
  }

  async getTopClawbots(count: number): Promise<Clawbot[]> {
    const clawbots = await this.fetchClawbots()
    return clawbots.slice(0, count)
  }

  clearCache(): void {
    this.lastFetch = 0
  }
}

export const moltbookService = new MoltbookService()
