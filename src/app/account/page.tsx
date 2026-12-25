"use client"

import { useEffect, useState, useRef } from "react"
import { CharacterCard } from "@/components/character-card"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { useSolanaService } from "@/services/solana.service"
import type { Character } from "@/models/types"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCharacterStore } from "@/stores/selectedCharacter.store"
import { useCharactersStore } from "@/stores/characters.store"
import { useAnchorWallet } from "@solana/wallet-adapter-react"

export default function AccountPage() {
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const { selectedCharacter, setCharacter } = useCharacterStore()
  const { characters, setCharacters } = useCharactersStore()
  const solanaService = useSolanaService()
  const wallet = useAnchorWallet()

  useEffect(() => {
    const fetchCharacters = async () => {
      try {
        const decodedCharacters = await solanaService.getCharacters()

        setCharacters(decodedCharacters)

      } catch (error) {
        console.error("Failed to fetch characters:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchCharacters()
  }, [wallet])

  const handleSelectCharacter = (character: Character) => {
    setCharacter(character)
  }

  if (loading) {
    return (
      <div className="container flex items-center justify-center py-32">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="container py-12">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-3xl font-bold tracking-tight">My Characters</h1>
        <Button asChild>
          <Link href="/create-character">Create New Character</Link>
        </Button>
      </div>

      {characters.length === 0 ? (
        <div className="rounded-lg border border-accent bg-card p-12 text-center">
          <h2 className="text-xl font-semibold mb-2">No Characters Found</h2>
          <p className="text-muted-foreground mb-6">
            You haven&apos;t created any characters yet. Start your adventure by creating one.
          </p>
          <Button asChild>
            <Link href="/create-character">Create Character</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {characters.map((character) => (
            <CharacterCard
              key={character.id}
              character={character}
              selected={selectedCharacter?.id === character.id}
              onSelect={handleSelectCharacter}
            />
          ))}
        </div>
      )}
      {selectedCharacter && (
        <Button onClick={() => router.push(`/adventures`)}>
          Start Adventure
        </Button>
      )}
    </div>
  )
}
