import { encodeImageForAtemAsync } from '@atem-connection/image-tools'
import { ImageTransformer, type ResizeMode } from '@julusian/image-rs'
import type { UploadBufferInfo } from 'atem-connection/dist/dataTransfer/dataTransferUploadBuffer.js'

export type StillScaleMode = Extract<ResizeMode, 'Fit' | 'Fill' | 'Exact'>

/**
 * Decode an image data URL (such as one resolved from a Companion Image Library variable
 * `$(image:name)`), resize it to the ATEM's active video mode dimensions, and encode it
 * into the ATEM's native YUVA422 format ready for `atem.uploadStill()`.
 *
 * Note: `@julusian/image-rs` supports PNG, JPEG, WebP, and GIF (not SVG).
 */
export async function encodeDataUrlForAtem(
	dataUrl: string,
	targetWidth: number,
	targetHeight: number,
	scaleMode: StillScaleMode = 'Fit',
): Promise<UploadBufferInfo> {
	const trimmed = dataUrl.trim()
	if (!trimmed) {
		throw new Error('No image data provided. Select an Image Library variable such as $(image:logo) or a data URL.')
	}

	if (/^data:image\/svg\+xml[;,]/i.test(trimmed)) {
		throw new Error('SVG images are not supported for ATEM still upload. Use PNG, JPEG, WebP, or GIF instead.')
	}

	if (!/^data:image\/[^;,]+;base64,/i.test(trimmed)) {
		throw new Error(
			'Unsupported image input. Expected a base64 image data URL (e.g. from a Companion Image Library variable like $(image:logo)).',
		)
	}

	const transformer = ImageTransformer.fromImageDataUrl(trimmed)

	if (scaleMode === 'Fit') {
		transformer.scale(targetWidth, targetHeight, 'Fit')
		const fitted = transformer.getCurrentDimensions()
		const padX = targetWidth - fitted.width
		const padY = targetHeight - fitted.height
		if (padX > 0 || padY > 0) {
			const padLeft = Math.floor(padX / 2)
			const padTop = Math.floor(padY / 2)
			transformer.pad(padLeft, padX - padLeft, padTop, padY - padTop, {
				red: 0,
				green: 0,
				blue: 0,
				alpha: 0,
			})
		}
	} else {
		transformer.scale(targetWidth, targetHeight, scaleMode)
	}

	const rgba = await transformer.toBuffer('rgba')
	if (rgba.width !== targetWidth || rgba.height !== targetHeight) {
		throw new Error(
			`Unexpected scaled image size ${rgba.width}x${rgba.height}; expected ${targetWidth}x${targetHeight}`,
		)
	}

	// `atem.uploadStill()` automatically applies RLE encoding when `isRleEncoded` is false.
	return encodeImageForAtemAsync(targetWidth, targetHeight, rgba.buffer, 'rgba')
}
