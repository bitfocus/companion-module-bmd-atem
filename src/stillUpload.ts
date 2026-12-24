import { createHash } from 'node:crypto'
import { ImageTransformer, type ComputedImage } from '@julusian/image-rs'
import { encodeImageForAtemAsync } from '@atem-connection/image-tools'
import type { Atem, UploadBufferInfo } from 'atem-connection'
import { getVideoModeInfo } from 'atem-connection/dist/lib/videoMode.js'
import type { StateWrapper } from './state.js'

export type StillFillMode = 'fit' | 'fill' | 'stretch'

export interface PreparedStill {
	/** The RGBA frame, at the resolution of the switcher */
	readonly image: ComputedImage
	/** The frame encoded for upload */
	readonly upload: UploadBufferInfo
	/** The hash the ATEM will report for this still once uploaded */
	readonly hash: string
}

function md5Base64(data: Buffer | string): string {
	return createHash('md5').update(data).digest('base64')
}

/**
 * Decode an image data url, and convert it to a frame ready to be uploaded to the ATEM
 */
export async function prepareStillForUpload(
	dataUrl: string,
	width: number,
	height: number,
	fillMode: StillFillMode,
): Promise<PreparedStill> {
	if (!dataUrl.startsWith('data:')) throw new Error('Image must be a data url (data:image/...;base64,...)')

	let transformer: ImageTransformer
	try {
		transformer = ImageTransformer.fromImageDataUrl(dataUrl)
	} catch (e) {
		throw new Error(`Failed to decode image: ${e instanceof Error ? e.message : e}`, { cause: e })
	}

	let image: ComputedImage
	switch (fillMode) {
		case 'stretch':
			image = await transformer.scale(width, height, 'Exact').toBuffer('rgba')
			break
		case 'fill':
			image = await transformer.scale(width, height, 'Fill').toBuffer('rgba')
			break
		case 'fit':
		default:
			image = await transformer.scale(width, height, 'Fit').toBuffer('rgba')
			if (image.width !== width || image.height !== height) {
				// Pad out to the full frame with transparency, keeping the image centered
				const left = Math.floor((width - image.width) / 2)
				const top = Math.floor((height - image.height) / 2)
				image = await ImageTransformer.fromBuffer(image.buffer, image.width, image.height, 'rgba')
					.pad(left, width - image.width - left, top, height - image.height - top, {
						red: 0,
						green: 0,
						blue: 0,
						alpha: 0,
					})
					.toBuffer('rgba')
			}
			break
	}

	if (image.width !== width || image.height !== height) {
		throw new Error(`Scaled image has unexpected size ${image.width}x${image.height}, expected ${width}x${height}`)
	}

	const upload = await encodeImageForAtemAsync(width, height, image.buffer, 'rgba')
	// atem-connection hashes the un-RLE-encoded data, so this matches what it will send
	const hash = upload.hash ?? md5Base64(upload.encodedData)

	return { image, upload: { ...upload, hash }, hash }
}

interface LastUpload {
	readonly inputHash: string
	readonly uploadedHash: string
}

export interface UploadStillRequest {
	slot: number
	dataUrl: string
	name: string
	fillMode: StillFillMode
	force: boolean
}

export type UploadStillResult = 'uploaded' | 'skipped' | 'superseded'

/**
 * Tracks uploads of stills, to allow skipping duplicate uploads and cancelling superseded ones
 */
export class StillUploader {
	readonly #inProgress = new Map<number, AbortController>()
	readonly #lastUploads = new Map<number, LastUpload>()

	async upload(
		atem: Atem | undefined,
		state: StateWrapper,
		request: UploadStillRequest,
		log?: (message: string) => void,
	): Promise<UploadStillResult> {
		if (!atem) throw new Error('Not connected')

		const resolution = getVideoModeInfo(state.state.settings.videoMode)
		if (!resolution) throw new Error('Unable to determine the current video mode')

		const { slot, dataUrl, name, fillMode } = request

		const inputHash = md5Base64(`${resolution.width}x${resolution.height}:${fillMode}:${name}:${dataUrl}`)

		const lastUpload = this.#lastUploads.get(slot)
		const currentStill = state.state.media.stillPool[slot]
		if (
			!request.force &&
			lastUpload &&
			lastUpload.inputHash === inputHash &&
			currentStill?.isUsed &&
			currentStill.hash === lastUpload.uploadedHash
		) {
			log?.(`Skipping upload of still ${slot + 1}, it is unchanged`)
			return 'skipped'
		}

		// Cancel any in-progress upload to this slot, it is no longer wanted
		this.#inProgress.get(slot)?.abort()
		const controller = new AbortController()
		this.#inProgress.set(slot, controller)

		let seededHash: string | undefined
		try {
			const prepared = await prepareStillForUpload(dataUrl, resolution.width, resolution.height, fillMode)
			if (controller.signal.aborted) return 'superseded'

			// Give the preview cache the image, so it doesn't need to download it back from the ATEM
			seededHash = prepared.hash
			state.mediaPoolCache.seedStill(slot, prepared.hash, prepared.image)

			await atem.uploadStill(slot, prepared.upload, name, '', { signal: controller.signal })

			this.#lastUploads.set(slot, { inputHash, uploadedHash: prepared.hash })
			seededHash = undefined

			return 'uploaded'
		} catch (e) {
			if (controller.signal.aborted) return 'superseded'
			throw e
		} finally {
			if (seededHash) state.mediaPoolCache.clearSeededStill(slot, seededHash)

			if (this.#inProgress.get(slot) === controller) this.#inProgress.delete(slot)
		}
	}

	/** Abort any uploads in progress, and forget any history */
	reset(): void {
		for (const controller of this.#inProgress.values()) controller.abort()
		this.#inProgress.clear()
		this.#lastUploads.clear()
	}
}
