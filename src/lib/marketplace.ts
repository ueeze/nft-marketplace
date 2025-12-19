// src/lib/marketplace.ts
import { ethers } from 'ethers'
import MARKETPLACE_ABI from './marketplaceAbi.json'
import ERC20_ABI from './erc20Abi.json'
import NFT_ABI from './abi.json'
import {
  MARKETPLACE_CONTRACT_ADDRESS,
  ERC20_CONTRACT_ADDRESS,
  CONTRACT_ADDRESS,
} from './constants'

function getProvider() {
  if (typeof window === 'undefined') return null
  const { ethereum } = window as any
  if (!ethereum) {
    alert('MetaMask가 설치되어 있지 않습니다.')
    return null
  }
  return new ethers.BrowserProvider(ethereum)
}

async function getSigner() {
  const provider = getProvider()
  if (!provider) throw new Error('MetaMask가 없습니다.')

  // 메타마스크 연결 팝업(계정 요청) 띄우기
  await provider.send('eth_requestAccounts', [])

  return await provider.getSigner()
}

export async function getMarketplaceContract() {
  const signer = await getSigner()
  return new ethers.Contract(
    MARKETPLACE_CONTRACT_ADDRESS,
    MARKETPLACE_ABI,
    signer
  )
}

export async function getErc20Contract() {
  const signer = await getSigner()
  return new ethers.Contract(ERC20_CONTRACT_ADDRESS, ERC20_ABI, signer)
}

export async function getNftContract() {
  const signer = await getSigner()
  return new ethers.Contract(CONTRACT_ADDRESS, NFT_ABI, signer)
}

export async function approveErc20ToMarketplace(amountEth: string) {
  const token = await getErc20Contract()
  const amount = ethers.parseEther(amountEth)
  const tx = await token.approve(MARKETPLACE_CONTRACT_ADDRESS, amount)
  return await tx.wait()
}

export async function approveNftToMarketplace(tokenId: number) {
  const nft = await getNftContract()
  const tx = await nft.approve(MARKETPLACE_CONTRACT_ADDRESS, tokenId)
  return await tx.wait()
}

export async function listOnMarketplace(tokenId: number, priceEth: string) {
  const market = await getMarketplaceContract()
  const price = ethers.parseEther(priceEth)
  const tx = await market.list(tokenId, price)
  const receipt = await tx.wait()
  return receipt
}

export async function buyFromMarketplace(listingId: number) {
  const market = await getMarketplaceContract()
  const tx = await market.buy(listingId)
  return await tx.wait()
}

export async function cancelListing(listingId: number) {
  const market = await getMarketplaceContract()
  const tx = await market.cancel(listingId)
  return await tx.wait()
}
