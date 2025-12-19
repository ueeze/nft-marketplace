'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { db } from '@/lib/firebase'
import {
  doc,
  getDoc,
  deleteDoc,
  updateDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore'

import {
  approveErc20ToMarketplace,
  approveNftToMarketplace,
  listOnMarketplace,
  buyFromMarketplace,
  cancelListing,
  getMarketplaceContract,
} from '@/lib/marketplace'

import { getTokenBalance } from '@/lib/token'
import { connectWallet } from '@/lib/eth'

type Listing = {
  id: string
  name: string
  description: string
  price: number
  imageUrl: string
  tokenURI: string
  tokenId?: number | null
  ownerUid?: string | null
  ownerAddress?: string | null
  sold?: boolean
  onchainListingId?: number | null
}

function toGateway(uri: string | undefined): string {
  if (!uri) return ''
  if (uri.startsWith('ipfs://')) {
    const cid = uri.replace('ipfs://', '')
    return `https://gateway.pinata.cloud/ipfs/${cid}`
  }
  return uri
}

function safeNumber(v: any, fallback = 0) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : fallback
}

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { user } = useAuth()

  const [item, setItem] = useState<Listing | null>(null)
  const [ownerName, setOwnerName] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [isEditing, setIsEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editPrice, setEditPrice] = useState('')

  const [busy, setBusy] = useState<string | null>(null)

  const [walletAddress, setWalletAddress] = useState<string>('')
  const [tokenBalance, setTokenBalance] = useState<string>('0')

  const isOwner = useMemo(() => {
    return !!user && !!item && !!item.ownerUid && user.uid === item.ownerUid
  }, [user, item])

  useEffect(() => {
    if (!id) return

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const ref = doc(db, 'listings', String(id))
        const snap = await getDoc(ref)

        if (!snap.exists()) {
          setError('존재하지 않는 작품입니다.')
          return
        }

        const data = snap.data() as any

        const listing: Listing = {
          id: snap.id,
          name: data.title ?? '',
          description: data.description ?? '',
          price: safeNumber(data.price, 0),
          imageUrl: toGateway(data.imageURI),
          tokenURI: data.tokenURI ?? '',
          tokenId:
            data.tokenId === 0 || data.tokenId ? Number(data.tokenId) : null,
          ownerUid: data.ownerUid ?? null,
          ownerAddress: data.ownerAddress ?? null,
          sold: data.sold ?? false,
          onchainListingId:
            data.onchainListingId === 0 || data.onchainListingId
              ? Number(data.onchainListingId)
              : null,
        }

        setItem(listing)
        setEditTitle(listing.name)
        setEditDescription(listing.description ?? '')
        setEditPrice(listing.price ? String(listing.price) : '')

        if (listing.ownerUid) {
          const profileRef = doc(db, `users/${listing.ownerUid}/profile/info`)
          const profileSnap = await getDoc(profileRef)
          if (profileSnap.exists()) {
            setOwnerName((profileSnap.data() as any).nickname ?? '사용자')
          } else {
            setOwnerName('사용자')
          }
        } else {
          setOwnerName('알 수 없음')
        }
      } catch (e) {
        console.error(e)
        setError('작품 정보를 불러오는 중 오류가 발생했습니다.')
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [id])

  // 지갑 주소 잡기(가능하면 자동 연결)
  useEffect(() => {
    ;(async () => {
      try {
        const addr = await connectWallet()
        if (addr) setWalletAddress(addr)
      } catch (e) {
        console.log('지갑 자동 연결 실패:', e)
      }
    })()
  }, [])

  // 토큰 잔액 조회(ERC20은 uid가 아니라 지갑 주소로 balanceOf 해야 함)
  useEffect(() => {
    if (!user || !walletAddress) {
      setTokenBalance('0')
      return
    }

    ;(async () => {
      try {
        const bal = await getTokenBalance(walletAddress)
        setTokenBalance(String(bal))
      } catch (e) {
        console.error(e)
        setTokenBalance('0')
      }
    })()
  }, [user, walletAddress])

  const handleDelete = async () => {
    if (!item) return
    if (!user) {
      alert('로그인 후 삭제할 수 있습니다.')
      return
    }
    if (!isOwner) {
      alert('작성자만 삭제할 수 있습니다.')
      return
    }

    const ok = confirm('정말 이 작품을 삭제하시겠습니까?')
    if (!ok) return

    try {
      await deleteDoc(doc(db, 'listings', item.id))
      alert('삭제되었습니다.')
      router.push('/')
    } catch (e) {
      console.error(e)
      alert('삭제 중 오류가 발생했습니다.')
    }
  }

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault()
    if (!item) return
    if (!user) {
      alert('로그인 후 수정할 수 있습니다.')
      return
    }
    if (!isOwner) {
      alert('작성자만 수정할 수 있습니다.')
      return
    }

    const newTitle = editTitle.trim()
    const newDesc = editDescription.trim()
    const newPriceNumber = safeNumber(editPrice, 0)

    try {
      await updateDoc(doc(db, 'listings', item.id), {
        title: newTitle,
        description: newDesc,
        price: newPriceNumber,
        updatedAt: serverTimestamp(),
      })

      setItem({
        ...item,
        name: newTitle,
        description: newDesc,
        price: newPriceNumber,
      })
      setIsEditing(false)
      alert('수정되었습니다.')
    } catch (e) {
      console.error(e)
      alert('수정 중 오류가 발생했습니다.')
    }
  }

  const handleApproveErc20 = async () => {
    if (!user) {
      alert('로그인이 필요합니다.')
      router.push('/login')
      return
    }
    if (!walletAddress) {
      alert('MetaMask 지갑 연결이 필요합니다.')
      return
    }
    if (!item) return
    if (item.sold) {
      alert('이미 판매 완료된 작품입니다.')
      return
    }
    if (item.price <= 0) {
      alert('가격이 올바르지 않습니다.')
      return
    }

    try {
      setBusy('erc20-approve')
      await approveErc20ToMarketplace(String(item.price))
      alert('ERC20 승인 완료')
    } catch (err: any) {
      console.error(err)
      alert('ERC20 승인 실패: ' + (err?.message ?? '오류'))
    } finally {
      setBusy(null)
    }
  }

  const handleBuyFromMarketplace = async () => {
    if (!user) {
      alert('로그인이 필요합니다.')
      router.push('/login')
      return
    }
    if (!walletAddress) {
      alert('MetaMask 지갑 연결이 필요합니다.')
      return
    }
    if (!item) return
    if (item.sold) {
      alert('이미 판매 완료된 작품입니다.')
      return
    }
    if (item.onchainListingId == null) {
      alert('마켓에 등록되지 않은 작품입니다.')
      return
    }

    try {
      setBusy('buy')

      const receipt = await buyFromMarketplace(item.onchainListingId)

      await setDoc(
        doc(db, `users/${user.uid}/purchases/${item.id}`),
        {
          listingId: item.id,
          onchainListingId: item.onchainListingId,
          tokenId: item.tokenId ?? null,
          price: item.price,
          seller: item.ownerAddress ?? null,
          txHash: receipt.hash,
          purchasedAt: serverTimestamp(),
        },
        { merge: true }
      )

      await updateDoc(doc(db, 'listings', item.id), {
        sold: true,
        soldAt: serverTimestamp(),
        buyerUid: user.uid,
      })

      alert('구매 성공')
      setItem({ ...item, sold: true })
    } catch (err: any) {
      console.error(err)
      alert('구매 실패: ' + (err?.message ?? '오류'))
    } finally {
      setBusy(null)
    }
  }

  const handleApproveNft = async () => {
    if (!user) {
      alert('로그인 후 이용 가능합니다.')
      router.push('/login')
      return
    }
    if (!walletAddress) {
      alert('MetaMask 지갑 연결이 필요합니다.')
      return
    }
    if (!item) return
    if (!isOwner) {
      alert('작성자만 가능합니다.')
      return
    }
    if (item.tokenId == null) {
      alert(
        'tokenId가 없습니다. (민팅 결과 tokenId를 Firestore에 저장해야 해요)'
      )
      return
    }

    try {
      setBusy('nft-approve')
      await approveNftToMarketplace(item.tokenId)
      alert('NFT 승인 완료')
    } catch (err: any) {
      console.error(err)
      alert('NFT 승인 실패: ' + (err?.message ?? '오류'))
    } finally {
      setBusy(null)
    }
  }

  const handleListOnMarketplace = async () => {
    if (!user) {
      alert('로그인 후 이용 가능합니다.')
      router.push('/login')
      return
    }
    if (!walletAddress) {
      alert('MetaMask 지갑 연결이 필요합니다.')
      return
    }
    if (!item) return
    if (!isOwner) {
      alert('작성자만 가능합니다.')
      return
    }
    if (item.sold) {
      alert('이미 판매 완료된 작품입니다.')
      return
    }
    if (item.tokenId == null) {
      alert(
        'tokenId가 없습니다. (민팅 결과 tokenId를 Firestore에 저장해야 해요)'
      )
      return
    }
    if (item.price <= 0) {
      alert('가격이 올바르지 않습니다.')
      return
    }
    if (item.onchainListingId != null) {
      alert('이미 마켓에 등록된 작품입니다.')
      return
    }

    try {
      setBusy('list')

      const receipt = await listOnMarketplace(item.tokenId, String(item.price))

      let listingId: number | null = null

      try {
        const market = await getMarketplaceContract()

        for (const log of receipt.logs) {
          try {
            // marketplace 컨트랙트에서 발생한 로그만 파싱
            const parsed = market.interface.parseLog(log as any)
            if (!parsed || !parsed.args) continue

            // args 중에서 숫자(bigint/number)로 보이는 첫 값 찾기
            for (const arg of Object.values(parsed.args)) {
              if (typeof arg === 'bigint') {
                listingId = Number(arg)
                break
              }
              if (typeof arg === 'number') {
                listingId = arg
                break
              }
            }

            if (listingId !== null) break
          } catch {
            // 다른 컨트랙트 로그 / 파싱 실패 로그는 무시
          }
        }
      } catch (e) {
        console.error(e)
      }

      if (listingId == null) {
        alert(
          '등록 트랜잭션은 성공했지만 onchainListingId를 자동으로 못 가져왔습니다. Marketplace 이벤트를 확인해주세요.'
        )
        return
      }

      await updateDoc(doc(db, 'listings', item.id), {
        onchainListingId: listingId,
        listedAt: serverTimestamp(),
      })

      alert(`마켓 등록 완료 (listingId: ${listingId})`)
      setItem({ ...item, onchainListingId: listingId })
    } catch (err: any) {
      console.error(err)
      alert('마켓 등록 실패: ' + (err?.message ?? '오류'))
    } finally {
      setBusy(null)
    }
  }

  const handleCancelListing = async () => {
    if (!user) {
      alert('로그인 후 이용 가능합니다.')
      router.push('/login')
      return
    }
    if (!walletAddress) {
      alert('MetaMask 지갑 연결이 필요합니다.')
      return
    }
    if (!item) return
    if (!isOwner) {
      alert('작성자만 가능합니다.')
      return
    }
    if (item.onchainListingId == null) {
      alert('마켓에 등록된 상태가 아닙니다.')
      return
    }

    const ok = confirm('마켓 등록을 취소할까요?')
    if (!ok) return

    try {
      setBusy('cancel')
      await cancelListing(item.onchainListingId)

      await updateDoc(doc(db, 'listings', item.id), {
        onchainListingId: null,
        canceledAt: serverTimestamp(),
      })

      alert('마켓 등록 취소 완료')
      setItem({ ...item, onchainListingId: null })
    } catch (err: any) {
      console.error(err)
      alert('취소 실패: ' + (err?.message ?? '오류'))
    } finally {
      setBusy(null)
    }
  }

  const handleAddToCart = async () => {
    if (!item) return
    if (!user) {
      alert('로그인 후 장바구니 이용 가능')
      router.push('/login')
      return
    }

    try {
      await setDoc(
        doc(db, `users/${user.uid}/cart/${item.id}`),
        {
          listingId: item.id,
          title: item.name,
          price: item.price,
          imageUrl: item.imageUrl,
          ownerUid: item.ownerUid ?? null,
          ownerAddress: item.ownerAddress ?? null,
          addedAt: serverTimestamp(),
        },
        { merge: true }
      )

      alert('장바구니에 담았습니다.')
    } catch (err) {
      console.error(err)
      alert('장바구니 오류')
    }
  }

  if (loading) {
    return (
      <main className="max-w-[1100px] mx-auto px-4 py-10">
        <p className="text-gray-500">불러오는 중...</p>
      </main>
    )
  }

  if (error || !item) {
    return (
      <main className="max-w-[1100px] mx-auto px-4 py-10">
        <p className="text-red-600">{error ?? '오류 발생'}</p>
        <button
          onClick={() => router.push('/')}
          className="mt-4 border px-4 py-2 rounded hover:bg-gray-100 transition"
        >
          메인으로
        </button>
      </main>
    )
  }

  const displayPrice = item.price > 0 ? `${item.price} OPMT` : '가격 미정'
  const isListed = item.onchainListingId != null

  return (
    <main className="max-w-[1100px] mx-auto px-4 py-10">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div>
          <img
            src={item.imageUrl}
            alt={item.name}
            className="w-full rounded-2xl border object-cover"
          />
        </div>

        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold mb-2">{item.name}</h1>

            <p className="text-sm text-gray-500 mb-1">
              등록한 사람: {ownerName ?? '알 수 없음'}
            </p>

            {item.sold ? (
              <p className="text-lg font-bold text-red-600">판매 완료</p>
            ) : (
              <>
                <p className="text-lg font-semibold text-violet-700">
                  {displayPrice}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  내 지갑:{' '}
                  {walletAddress
                    ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(
                        -4
                      )}`
                    : '미연결'}
                </p>
                <p className="text-xs text-gray-500">
                  내 보유 OPMT: {tokenBalance}
                </p>
                <p className="text-xs text-gray-500">
                  마켓 상태:{' '}
                  {isListed
                    ? `등록됨 (ID: ${item.onchainListingId})`
                    : '미등록'}
                </p>
              </>
            )}
          </div>

          <div>
            <h2 className="text-sm font-semibold text-gray-700">작품 설명</h2>
            <p className="text-sm text-gray-600 whitespace-pre-line">
              {item.description || '설명 없음'}
            </p>
          </div>

          {!item.sold && !isOwner && (
            <div className="space-y-3">
              <div className="flex gap-3">
                <button
                  onClick={handleApproveErc20}
                  disabled={busy !== null}
                  className="bg-gray-900 text-white px-5 py-2 rounded-lg font-semibold hover:bg-black disabled:opacity-60 transition"
                >
                  {busy === 'erc20-approve' ? '승인 중...' : 'ERC20 승인'}
                </button>

                <button
                  onClick={handleBuyFromMarketplace}
                  disabled={busy !== null || !isListed}
                  className="bg-green-600 text-white px-5 py-2 rounded-lg font-semibold hover:bg-green-700 disabled:opacity-60 transition"
                >
                  {busy === 'buy' ? '구매 중...' : '마켓에서 구매'}
                </button>
              </div>

              <button
                onClick={handleAddToCart}
                className="bg-violet-700 text-white px-5 py-2 rounded-lg font-semibold hover:bg-violet-800 transition"
              >
                장바구니 담기
              </button>

              {!isListed && (
                <p className="text-xs text-gray-500">
                  이 작품은 아직 마켓에 등록되지 않았습니다. 판매자(등록자)가
                  마켓 등록을 해야 구매할 수 있어요.
                </p>
              )}
            </div>
          )}

          {isOwner && !item.sold && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={handleApproveNft}
                  disabled={busy !== null}
                  className="px-4 py-2 rounded-lg border border-violet-600 text-violet-700 font-medium hover:bg-violet-600 hover:text-white disabled:opacity-60 transition"
                >
                  {busy === 'nft-approve' ? '승인 중...' : 'NFT 승인'}
                </button>

                <button
                  onClick={handleListOnMarketplace}
                  disabled={busy !== null || item.tokenId == null || isListed}
                  className="px-4 py-2 rounded-lg bg-violet-700 text-white font-semibold hover:bg-violet-800 disabled:opacity-60 transition"
                >
                  {busy === 'list' ? '등록 중...' : '마켓 등록'}
                </button>

                <button
                  onClick={handleCancelListing}
                  disabled={busy !== null || !isListed}
                  className="px-4 py-2 rounded-lg bg-gray-200 text-gray-900 font-semibold hover:bg-gray-300 disabled:opacity-60 transition"
                >
                  {busy === 'cancel' ? '취소 중...' : '등록 취소'}
                </button>
              </div>

              {item.tokenId == null && (
                <p className="text-xs text-red-600">
                  tokenId가 없어서 마켓 등록을 못 합니다. 민팅 시 tokenId를
                  Firestore listings 문서에 저장해야 해요.
                </p>
              )}

              {!isEditing ? (
                <div className="flex gap-3">
                  <button
                    onClick={() => setIsEditing(true)}
                    className="px-4 py-2 rounded-lg border border-violet-600 text-violet-700 font-medium hover:bg-violet-600 hover:text-white transition"
                  >
                    수정하기
                  </button>

                  <button
                    onClick={handleDelete}
                    className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 transition"
                  >
                    삭제하기
                  </button>
                </div>
              ) : (
                <form onSubmit={handleUpdate} className="space-y-3">
                  <div>
                    <label className="text-xs">제목</label>
                    <input
                      className="w-full border rounded px-3 py-2 text-sm"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="text-xs">설명</label>
                    <textarea
                      className="w-full border rounded px-3 py-2 text-sm h-24"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="text-xs">가격</label>
                    <input
                      className="w-full border rounded px-3 py-2 text-sm"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                    />
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="submit"
                      className="px-4 py-2 bg-black text-white rounded hover:bg-gray-900 transition"
                    >
                      수정 저장
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-4 py-2 border rounded hover:bg-gray-100 transition"
                    >
                      취소
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
