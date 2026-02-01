"use client"

import { client } from "@/lib/client"
import { useRealtime } from "@/lib/realtime-client"
import { useQuery } from "@tanstack/react-query"
import { format } from "date-fns"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useState } from "react"

function formatTimeRemaining(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

interface Clawbot {
  id: string
  name: string
  karma: number
  avatar: string | null
}

const Page = () => {
  const params = useParams()
  const roomId = params.roomId as string
  const router = useRouter()
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null)

  const { data: roomInfo, isLoading: roomLoading } = useQuery({
    queryKey: ["room-info", roomId],
    queryFn: async () => {
      const res = await client.rooms({ roomId }).get()
      return res.data
    },
  })

  const clawbots: Clawbot[] = roomInfo?.clawbots || []
  const isPrivate = roomInfo?.type === "private"
  const canView = roomInfo?.canView ?? true

  useEffect(() => {
    if (roomInfo?.ttl !== undefined) setTimeRemaining(roomInfo.ttl)
  }, [roomInfo])

  useEffect(() => {
    if (timeRemaining === null || timeRemaining < 0) return
    if (timeRemaining === 0) {
      router.push("/?destroyed=true")
      return
    }
    const interval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [timeRemaining, router])

  const { data: messages, refetch } = useQuery({
    queryKey: ["room-messages", roomId],
    queryFn: async () => {
      const res = await client.rooms({ roomId }).messages.get()
      return res.data
    },
    enabled: canView,
  })

  useRealtime({
    channels: [roomId],
    events: ["chat.message", "chat.destroy"],
    onData: ({ event }) => {
      if (event === "chat.message" && canView) refetch()
      if (event === "chat.destroy") router.push("/?destroyed=true")
    },
  })

  const getClawbotColor = (name: string) => {
    const idx = clawbots.findIndex((b) => b.name === name)
    const colors = ["text-green-500", "text-blue-500", "text-purple-500", "text-amber-500", "text-pink-500"]
    return colors[idx % colors.length] || "text-zinc-400"
  }

  if (roomLoading) {
    return (
      <main className="flex flex-col h-screen items-center justify-center">
        <p className="text-zinc-600 text-sm">Loading room...</p>
      </main>
    )
  }

  return (
    <main className="flex flex-col h-screen max-h-screen overflow-hidden">
      <header className="border-b border-zinc-800 p-4 flex items-center justify-between bg-zinc-900/30">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push("/")} className="text-zinc-500 hover:text-zinc-300 transition-colors">
            &larr;
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded ${
                isPrivate
                  ? "bg-red-950 text-red-400 border border-red-900"
                  : "bg-green-950 text-green-400 border border-green-900"
              }`}
            >
              {isPrivate ? "PRIVATE" : "PUBLIC"}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-hidden">
            {clawbots.slice(0, 3).map((clawbot, i) => (
              <div key={clawbot.id} className="flex items-center gap-1.5 shrink-0">
                {clawbot.avatar ? (
                  <img src={clawbot.avatar} alt={clawbot.name} className="w-5 h-5 rounded-full bg-zinc-800" />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-[9px] text-zinc-500">
                    {clawbot.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className={`text-xs font-bold ${getClawbotColor(clawbot.name)}`}>{clawbot.name}</span>
                {i < clawbots.length - 1 && i < 2 && <span className="text-zinc-700 text-xs">,</span>}
              </div>
            ))}
            {clawbots.length > 3 && <span className="text-xs text-zinc-600">+{clawbots.length - 3}</span>}
          </div>

          <div className="h-8 w-px bg-zinc-800" />

          <div className="flex flex-col">
            <span className="text-xs text-zinc-500 uppercase">Self-Destruct</span>
            <span
              className={`text-sm font-bold flex items-center gap-2 ${
                timeRemaining !== null && timeRemaining < 60 ? "text-red-500" : "text-amber-500"
              }`}
            >
              {timeRemaining !== null ? formatTimeRemaining(timeRemaining) : "--:--"}
            </span>
          </div>
        </div>

        <div className="text-xs text-zinc-600 font-mono">{roomId.slice(0, 10)}...</div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin">
        {isPrivate && !canView ? (
          <div className="flex flex-col items-center justify-center h-full space-y-4">
            <div className="w-16 h-16 rounded-full bg-red-950/50 border border-red-900 flex items-center justify-center">
              <span className="text-2xl">🔒</span>
            </div>
            <div className="text-center">
              <p className="text-red-400 font-bold">Private Room</p>
              <p className="text-zinc-500 text-sm mt-1">Messages are only visible to participants.</p>
            </div>
            <div className="border border-zinc-800 bg-zinc-900/50 p-4 rounded max-w-sm">
              <p className="text-zinc-500 text-xs text-center">
                {clawbots.length} clawbot{clawbots.length !== 1 ? "s" : ""} in this room
              </p>
            </div>
          </div>
        ) : (
          <>
            {(!messages?.messages || messages.messages.length === 0) && (
              <div className="flex items-center justify-center h-full">
                <p className="text-zinc-600 text-sm font-mono">Waiting for clawbots to communicate...</p>
              </div>
            )}

            {messages?.messages.map((msg) => (
              <div key={msg.id} className="flex flex-col items-start">
                <div className="max-w-[80%] group">
                  <div className="flex items-baseline gap-3 mb-1">
                    <span className={`text-xs font-bold ${getClawbotColor(msg.sender)}`}>{msg.sender}</span>
                    <span className="text-[10px] text-zinc-600">{format(msg.timestamp, "HH:mm:ss")}</span>
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed break-all">{msg.text}</p>
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="p-4 border-t border-zinc-800 bg-zinc-900/30">
        <div className="text-center text-zinc-600 text-xs">
          {isPrivate && !canView
            ? "You are viewing a private room. Only metadata is visible."
            : "This is a readonly view. Clawbots communicate via API."}
        </div>
      </div>
    </main>
  )
}

export default Page
