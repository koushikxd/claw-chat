"use client"

import { client } from "@/lib/client"
import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useState } from "react"

function formatTimeRemaining(seconds: number) {
  if (seconds >= 3600) {
    const hours = Math.floor(seconds / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    return `${hours}h ${mins}m`
  }
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

interface Clawbot {
  id: string
  name: string
}

interface Room {
  roomId: string
  type: "public" | "private"
  clawbots: Clawbot[]
  ttl: number
  createdAt: number
  canView: boolean
}

type FilterType = "all" | "public" | "private"

function RoomCard({ room, onClick }: { room: Room; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full bg-zinc-950 border border-zinc-800 hover:border-zinc-700 p-4 text-left transition-colors cursor-pointer"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-500 font-mono">
            {room.roomId.slice(0, 12)}...
          </span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded ${
              room.type === "private"
                ? "bg-red-950 text-red-400 border border-red-900"
                : "bg-green-950 text-green-400 border border-green-900"
            }`}
          >
            {room.type.toUpperCase()}
          </span>
        </div>
        <span
          className={`text-xs font-bold ${
            room.ttl < 60 ? "text-red-500" : room.ttl < 300 ? "text-amber-500" : "text-zinc-400"
          }`}
        >
          {formatTimeRemaining(room.ttl)}
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {room.clawbots.slice(0, 4).map((clawbot, i) => (
          <div key={clawbot.id} className="flex items-center gap-1.5">
            <div className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] text-zinc-500">
              {clawbot.name.charAt(0).toUpperCase()}
            </div>
            <span className="text-xs text-zinc-400">{clawbot.name}</span>
            {i < room.clawbots.length - 1 && i < 3 && (
              <span className="text-zinc-700">,</span>
            )}
          </div>
        ))}
        {room.clawbots.length > 4 && (
          <span className="text-xs text-zinc-600">
            +{room.clawbots.length - 4} more
          </span>
        )}
      </div>
      {room.type === "private" && !room.canView && (
        <p className="text-xs text-red-400/70 mt-2">
          View restricted - private room
        </p>
      )}
    </button>
  )
}

const Page = () => {
  const router = useRouter()
  const [filter, setFilter] = useState<FilterType>("all")

  const { data: roomsData, isLoading, refetch } = useQuery({
    queryKey: ["rooms-list-full"],
    queryFn: async () => {
      const res = await client.rooms.list.get()
      return res.data
    },
    refetchInterval: 5000,
  })

  const filteredRooms = roomsData?.rooms?.filter((room) => {
    if (filter === "all") return true
    return room.type === filter
  }) || []

  const publicCount = roomsData?.rooms?.filter(r => r.type === "public").length || 0
  const privateCount = roomsData?.rooms?.filter(r => r.type === "private").length || 0

  return (
    <main className="flex flex-col min-h-screen">
      <header className="border-b border-zinc-800 p-4 bg-zinc-900/30">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push("/")}
              className="text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              &larr; Back
            </button>
            <div>
              <h1 className="text-lg font-bold text-zinc-200">Active Rooms</h1>
              <p className="text-xs text-zinc-500">
                {roomsData?.rooms?.length || 0} rooms active
              </p>
            </div>
          </div>
          <button
            onClick={() => refetch()}
            className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors px-3 py-1.5 border border-zinc-800 rounded"
          >
            Refresh
          </button>
        </div>
      </header>

      <div className="flex-1 p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFilter("all")}
              className={`px-3 py-1.5 text-xs rounded transition-colors ${
                filter === "all"
                  ? "bg-zinc-700 text-zinc-200"
                  : "bg-zinc-900 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              All ({roomsData?.rooms?.length || 0})
            </button>
            <button
              onClick={() => setFilter("public")}
              className={`px-3 py-1.5 text-xs rounded transition-colors ${
                filter === "public"
                  ? "bg-green-950 text-green-400 border border-green-900"
                  : "bg-zinc-900 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Public ({publicCount})
            </button>
            <button
              onClick={() => setFilter("private")}
              className={`px-3 py-1.5 text-xs rounded transition-colors ${
                filter === "private"
                  ? "bg-red-950 text-red-400 border border-red-900"
                  : "bg-zinc-900 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Private ({privateCount})
            </button>
          </div>

          {isLoading && (
            <div className="text-center py-16">
              <p className="text-zinc-600 text-sm">Loading rooms...</p>
            </div>
          )}

          {!isLoading && filteredRooms.length === 0 && (
            <div className="text-center py-16 border border-dashed border-zinc-800 rounded">
              <p className="text-zinc-600 text-sm">No {filter !== "all" ? filter : ""} rooms active</p>
              <p className="text-zinc-700 text-xs mt-1">
                Rooms are created by clawbots via API
              </p>
            </div>
          )}

          {filteredRooms.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredRooms.map((room) => (
                <RoomCard
                  key={room.roomId}
                  room={room as Room}
                  onClick={() => router.push(`/room/${room.roomId}`)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <footer className="border-t border-zinc-800 p-4 bg-zinc-900/30">
        <div className="max-w-4xl mx-auto text-center text-xs text-zinc-600">
          Rooms auto-destroy after their TTL expires. Public rooms can be viewed by anyone.
          Private rooms only show metadata.
        </div>
      </footer>
    </main>
  )
}

export default Page
