import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Enums, type UploadBufferInfo } from 'atem-connection'
import { ImageTransformer } from '@julusian/image-rs'
import { prepareStillForUpload, StillUploader } from '../stillUpload.js'
import { MediaPoolPreviewCache } from '../mediaPoolPreviews.js'
import { getVideoModeInfo } from 'atem-connection/dist/lib/videoMode.js'
import { makeMockAtem, makeTestState } from './helpers.js'
import type { StateWrapper } from '../state.js'

/** Build a solid colour PNG data url */
async function makeDataUrl(width: number, height: number, rgba = [255, 0, 0, 255]): Promise<string> {
	const buffer = Buffer.alloc(width * height * 4)
	for (let i = 0; i < buffer.length; i += 4) buffer.set(rgba, i)
	return ImageTransformer.fromBuffer(buffer, width, height, 'rgba').toDataUrl('png')
}

function pixelAt(image: { buffer: Buffer; width: number }, x: number, y: number): number[] {
	const offset = (y * image.width + x) * 4
	return Array.from(image.buffer.subarray(offset, offset + 4))
}

describe('prepareStillForUpload', () => {
	test('fit letterboxes with transparency', async () => {
		const dataUrl = await makeDataUrl(20, 20)

		const prepared = await prepareStillForUpload(dataUrl, 40, 20, 'fit')
		expect(prepared.image.width).toBe(40)
		expect(prepared.image.height).toBe(20)
		expect(pixelAt(prepared.image, 0, 10)[3]).toBe(0) // padding is transparent
		expect(pixelAt(prepared.image, 20, 10)).toEqual([255, 0, 0, 255]) // image is centered
	})

	test('fill covers the whole frame', async () => {
		const dataUrl = await makeDataUrl(20, 20)

		const prepared = await prepareStillForUpload(dataUrl, 40, 20, 'fill')
		expect(prepared.image.width).toBe(40)
		expect(prepared.image.height).toBe(20)
		expect(pixelAt(prepared.image, 0, 10)).toEqual([255, 0, 0, 255])
	})

	test('stretch covers the whole frame', async () => {
		const dataUrl = await makeDataUrl(10, 30)

		const prepared = await prepareStillForUpload(dataUrl, 40, 20, 'stretch')
		expect(prepared.image.width).toBe(40)
		expect(prepared.image.height).toBe(20)
		expect(pixelAt(prepared.image, 0, 0)).toEqual([255, 0, 0, 255])
	})

	test('hash is the one which will be sent to the atem', async () => {
		const dataUrl = await makeDataUrl(40, 20)

		const prepared = await prepareStillForUpload(dataUrl, 40, 20, 'fit')
		expect(prepared.upload.rawDataLength).toBe(40 * 20 * 4)
		expect(prepared.hash).toBeTruthy()
		expect(prepared.upload.hash).toBe(prepared.hash)

		// Deterministic, so that identical images can be matched
		const again = await prepareStillForUpload(dataUrl, 40, 20, 'fit')
		expect(again.hash).toBe(prepared.hash)
	})

	test('rejects non data urls', async () => {
		await expect(prepareStillForUpload('/tmp/image.png', 40, 20, 'fit')).rejects.toThrow(/data url/)
	})

	test('rejects invalid images', async () => {
		await expect(prepareStillForUpload('data:image/png;base64,bm90IGFuIGltYWdl', 40, 20, 'fit')).rejects.toThrow(
			/Failed to decode image/,
		)
	})
})

const VIDEO_MODE = Enums.VideoMode.N525i5994NTSC
const RESOLUTION = getVideoModeInfo(VIDEO_MODE)!

describe('StillUploader', () => {
	let mock: ReturnType<typeof makeMockAtem>
	let state: StateWrapper
	let fetchStillFrame: ReturnType<typeof vi.fn>
	let uploader: StillUploader

	/** Simulate the ATEM reporting the uploaded still */
	function applyUploadToState(slot: number, name: string): void {
		const call = mock.calls.filter((c) => c.method === 'uploadStill').at(-1)!
		const info = call.args[1] as UploadBufferInfo
		state.state.media.stillPool[slot] = { isUsed: true, hash: info.hash!, fileName: name }
		state.mediaPoolCache.checkUpdatedState(state.state)
	}

	beforeEach(() => {
		mock = makeMockAtem()
		uploader = new StillUploader()
		fetchStillFrame = vi.fn(async () => ({
			buffer: Buffer.alloc(RESOLUTION.width * RESOLUTION.height * 4),
			width: RESOLUTION.width,
			height: RESOLUTION.height,
		}))

		const baseState = makeTestState()
		baseState.state.settings.videoMode = VIDEO_MODE
		for (let i = 0; i < 5; i++) baseState.state.media.stillPool[i] = { isUsed: false, hash: '', fileName: '' }

		state = {
			...baseState,
			mediaPoolCache: new MediaPoolPreviewCache(baseState.state, fetchStillFrame, () => null),
			stillUploader: uploader,
		}
	})

	test('uploads at the switcher resolution', async () => {
		const dataUrl = await makeDataUrl(64, 64)

		const result = await uploader.upload(mock.atem, state, {
			slot: 2,
			dataUrl,
			name: 'Test',
			fillMode: 'fit',
			force: false,
		})
		expect(result).toBe('uploaded')

		const call = mock.onlyCall('uploadStill')
		const [slot, info, name, description] = call.args as [number, UploadBufferInfo, string, string]
		expect(slot).toBe(2)
		expect(info.rawDataLength).toBe(RESOLUTION.width * RESOLUTION.height * 4)
		expect(name).toBe('Test')
		expect(description).toBe('')
	})

	test('skips an unchanged upload, unless forced', async () => {
		const dataUrl = await makeDataUrl(64, 64)
		const request = { slot: 1, dataUrl, name: 'Test', fillMode: 'fit' as const, force: false }

		expect(await uploader.upload(mock.atem, state, request)).toBe('uploaded')
		applyUploadToState(1, 'Test')

		expect(await uploader.upload(mock.atem, state, request)).toBe('skipped')
		expect(await uploader.upload(mock.atem, state, { ...request, force: true })).toBe('uploaded')

		expect(mock.calls.filter((c) => c.method === 'uploadStill')).toHaveLength(2)
	})

	test('uploads again when the input changes', async () => {
		const request = {
			slot: 1,
			dataUrl: await makeDataUrl(64, 64),
			name: 'Test',
			fillMode: 'fit' as const,
			force: false,
		}

		await uploader.upload(mock.atem, state, request)
		applyUploadToState(1, 'Test')

		expect(await uploader.upload(mock.atem, state, { ...request, name: 'Other' })).toBe('uploaded')
		expect(await uploader.upload(mock.atem, state, { ...request, fillMode: 'fill' })).toBe('uploaded')
		expect(
			await uploader.upload(mock.atem, state, { ...request, dataUrl: await makeDataUrl(64, 64, [0, 255, 0, 255]) }),
		).toBe('uploaded')
	})

	test('uploads again when the slot was changed by something else', async () => {
		const request = {
			slot: 1,
			dataUrl: await makeDataUrl(64, 64),
			name: 'Test',
			fillMode: 'fit' as const,
			force: false,
		}

		await uploader.upload(mock.atem, state, request)
		applyUploadToState(1, 'Test')

		state.state.media.stillPool[1] = { isUsed: true, hash: 'something-else', fileName: 'Other' }

		expect(await uploader.upload(mock.atem, state, request)).toBe('uploaded')
	})

	test('preview cache uses the uploaded image instead of downloading it', async () => {
		state.mediaPoolCache.subscribe({ isClip: false, slot: 3, frameIndex: 0 }, 'feedback1')

		await uploader.upload(mock.atem, state, {
			slot: 3,
			dataUrl: await makeDataUrl(64, 64),
			name: 'Test',
			fillMode: 'fit',
			force: false,
		})
		applyUploadToState(3, 'Test')

		expect(fetchStillFrame).not.toHaveBeenCalled()

		const preview = await state.mediaPoolCache.getPreviewImage(
			{ isClip: false, slot: 3, frameIndex: 0 },
			{ position: 'center', crop: 'none', buttonWidth: 72, buttonHeight: 72, showStatus: false },
		)
		expect(preview).toBeTruthy()
	})

	test('preview cache uses the uploaded image when subscribed later', async () => {
		await uploader.upload(mock.atem, state, {
			slot: 3,
			dataUrl: await makeDataUrl(64, 64),
			name: 'Test',
			fillMode: 'fit',
			force: false,
		})
		applyUploadToState(3, 'Test')

		state.mediaPoolCache.subscribe({ isClip: false, slot: 3, frameIndex: 0 }, 'feedback1')
		expect(fetchStillFrame).not.toHaveBeenCalled()
	})

	test('a failed upload does not seed the cache', async () => {
		const failingAtem = new Proxy(
			{},
			{ get: () => async () => Promise.reject(new Error('Upload failed')) },
		) as unknown as typeof mock.atem

		const dataUrl = await makeDataUrl(64, 64)
		await expect(
			uploader.upload(failingAtem, state, { slot: 3, dataUrl, name: 'Test', fillMode: 'fit', force: false }),
		).rejects.toThrow('Upload failed')

		// Something else then puts an image with the same hash in the slot
		const prepared = await prepareStillForUpload(dataUrl, RESOLUTION.width, RESOLUTION.height, 'fit')
		state.state.media.stillPool[3] = { isUsed: true, hash: prepared.hash, fileName: 'Test' }
		state.mediaPoolCache.checkUpdatedState(state.state)

		state.mediaPoolCache.subscribe({ isClip: false, slot: 3, frameIndex: 0 }, 'feedback1')
		expect(fetchStillFrame).toHaveBeenCalledTimes(1)
	})
})
