/** Implementación mínima y sin dependencias del protocolo Art-Net 4. */

export const ARTNET_PORT = 6454
const ID = [0x41, 0x72, 0x74, 0x2d, 0x4e, 0x65, 0x74, 0x00] // "Art-Net\0"
const OP_DMX = 0x5000
const OP_POLL = 0x2000

/** Puerto Art-Net (0–32767) a partir de universo y subuniverso. */
export function toPortAddress(universe: number, subUniverse = 0, net = 0): number {
  return ((net & 0x7f) << 8) | ((subUniverse & 0x0f) << 4) | (universe & 0x0f)
}

/** Número de universo "de consola" (0…N) a puerto Art-Net de 15 bits. */
export function universeToPort(universe: number): number {
  return Math.max(0, Math.min(0x7fff, Math.round(universe)))
}

/**
 * Construye un paquete ArtDMX. `data` puede tener hasta 512 canales; Art-Net
 * exige una longitud par, así que se rellena a 512 cuando hace falta.
 */
export function buildArtDmx(portAddress: number, data: Uint8Array, sequence = 0): Uint8Array {
  const length = 512
  const packet = new Uint8Array(18 + length)
  packet.set(ID, 0)
  packet[8] = OP_DMX & 0xff
  packet[9] = (OP_DMX >> 8) & 0xff
  packet[10] = 0 // Protocol version high
  packet[11] = 14 // Protocol version low
  packet[12] = sequence & 0xff
  packet[13] = 0 // physical
  packet[14] = portAddress & 0xff // sub-uni
  packet[15] = (portAddress >> 8) & 0x7f // net
  packet[16] = (length >> 8) & 0xff
  packet[17] = length & 0xff
  packet.set(data.subarray(0, Math.min(length, data.length)), 18)
  return packet
}

/** ArtPoll para que los nodos anuncien su presencia en la red. */
export function buildArtPoll(): Uint8Array {
  const packet = new Uint8Array(18)
  packet.set(ID, 0)
  packet[8] = OP_POLL & 0xff
  packet[9] = (OP_POLL >> 8) & 0xff
  packet[10] = 0
  packet[11] = 14
  packet[12] = 0x02 // TalkToMe: enviar ArtPollReply a todos
  packet[13] = 0x00
  return packet
}

export interface ArtDmxPacket {
  universe: number
  data: Uint8Array
}

/** Lee la cabecera Art-Net y devuelve el universo y los canales si es ArtDMX. */
export function parseArtDmx(buffer: Uint8Array): ArtDmxPacket | null {
  if (buffer.length < 18) return null
  for (let i = 0; i < ID.length; i++) if (buffer[i] !== ID[i]) return null
  const opcode = buffer[8] | (buffer[9] << 8)
  if (opcode !== OP_DMX) return null
  const universe = buffer[14] | (buffer[15] << 8)
  const length = (buffer[16] << 8) | buffer[17]
  if (length <= 0 || length > 512 || buffer.length < 18 + length) return null
  return { universe, data: buffer.slice(18, 18 + length) }
}
