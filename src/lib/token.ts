import { ethers } from 'ethers'
import ERC20_ABI from './erc20Abi.json'
import { ERC20_CONTRACT_ADDRESS } from './constants'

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
  const signer = await provider?.getSigner()
  if (!provider || !signer) throw new Error('지갑이 연결되지 않았습니다.')
  return signer
}

async function getErc20Contract() {
  const signer = await getSigner()
  return new ethers.Contract(ERC20_CONTRACT_ADDRESS, ERC20_ABI, signer)
}

export async function getCurrentWalletAddress(): Promise<string> {
  const signer = await getSigner()
  return await signer.getAddress()
}

export async function requestAirdrop() {
  const token = await getErc20Contract()
  const tx = await token.requestTokens()
  return await tx.wait()
}

export async function getTokenBalance(address: string) {
  const token = await getErc20Contract()
  const [bal, decimals]: [bigint, number] = await Promise.all([
    token.balanceOf(address),
    token.decimals(),
  ])
  return Number(ethers.formatUnits(bal, decimals))
}

/**
 * 지갑 주소를 넘기면 그 주소 기준,
 * 안 넘기면 현재 연결된 지갑 기준으로 잔액을 문자열로 반환(표시용).
 */
export async function getTokenBalanceOf(address?: string): Promise<string> {
  const token = await getErc20Contract()
  const target = address ?? (await getCurrentWalletAddress())

  const [bal, decimals]: [bigint, number] = await Promise.all([
    token.balanceOf(target),
    token.decimals(),
  ])

  return ethers.formatUnits(bal, decimals)
}

/**
 * 특정 spender(예: 마켓 컨트랙트)에게 amount 만큼 approve
 * amount는 "1000" 같은 문자열로 입력 (토큰 decimals 반영)
 */
export async function approveToken(spender: string, amount: string) {
  const token = await getErc20Contract()
  const decimals: number = await token.decimals()
  const parsed = ethers.parseUnits(amount, decimals)

  const tx = await token.approve(spender, parsed)
  return await tx.wait()
}
