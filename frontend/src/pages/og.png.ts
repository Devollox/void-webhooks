export const prerender = true

import { ImageResponse } from '@vercel/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

export async function GET() {
	const fontsDir = path.join(process.cwd(), 'public')

	const [interRegular, interSemiBold, logoData] = await Promise.all([
		readFile(path.join(fontsDir, 'Inter-Regular.ttf')),
		readFile(path.join(fontsDir, 'Inter-SemiBold.ttf')),
		readFile(path.join(fontsDir, 'logo.png')),
	])

	const logoBase64 = `data:image/png;base64,${logoData.toString('base64')}`

	return new ImageResponse(
		{
			type: 'div',
			props: {
				style: {
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					width: '1200px',
					height: '486px',
					background: '#09090a',
					padding: '72px 80px',
					fontFamily: '"Inter"',
				},
				children: [
					{
						type: 'img',
						props: {
							src: logoBase64,
							width: 44,
							height: 44,
							style: { objectFit: 'contain' },
						},
					},
					{
						type: 'div',
						props: {
							style: {
								display: 'flex',
								flexDirection: 'column',
								gap: '16px',
							},
							children: [
								{
									type: 'div',
									props: {
										style: {
											fontSize: '72px',
											fontWeight: 600,
											color: '#f7f8f8',
											letterSpacing: '-2.5px',
											lineHeight: 1,
											display: 'flex',
										},
										children: 'Webhooks API',
									},
								},
								{
									type: 'div',
									props: {
										style: {
											fontSize: '28px',
											fontWeight: 400,
											color: '#4a4c52',
											letterSpacing: '-0.3px',
											lineHeight: 1.4,
											display: 'flex',
										},
										children: 'HTTP endpoints for Void Presence webhooks service.',
									},
								},
							],
						},
					},
				],
			},
		},
		{
			width: 1200,
			height: 630,
			fonts: [
				{ name: 'Inter', data: interRegular, style: 'normal', weight: 400 },
				{ name: 'Inter', data: interSemiBold, style: 'normal', weight: 600 },
			],
		}
	)
}
