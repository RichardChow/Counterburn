class_name CauseCGData
extends RefCounted

## 《一号员》V1.1 §11.4 起火原因过场分镜库（15–25s，REPLACED 电影实机光影语言，不设反派）
## 四条硬规则：不给反派只给疏忽；定格在失控前 1 帧作为首条现场证据；可跳过但丢失先验火点线索；与报警人证词存在“半真”张力。
## 策划 / 发起：Yang ｜ 制作：RichardChow

static func get_storyboard(cg_id: String) -> Dictionary:
	if cg_id == "cg_brushfire_cigarette":
		return {
			"id": "cg_brushfire_cigarette",
			"title": "火因回溯 · 北环路旁",
			"total_s": 16.0,
			"clue_key": "clue_brushfire_origin",
			"clue_text": "先验线索：火源在西侧路基干草坡，偏西风正将火锋推向东侧临时工棚（须占西侧上风位截断）。",
			"shots": [
				{
					"start_s": 0.0, "end_s": 4.5,
					"caption": "14:18 · 北环路城乡结合部 · 干燥西北风 6.5 m/s",
					"sub": "连日无雨，路基边枯草含水率已降至 18%。",
					"tint": Color(0.18, 0.24, 0.30),
					"glow": Color(0.25, 0.32, 0.42),
					"cam_zoom": 1.0,
				},
				{
					"start_s": 4.5, "end_s": 9.5,
					"caption": "一辆路过面包车降下车窗，半截未熄的烟头弹入路肩草丛。",
					"sub": "没有恶意，只是一次顺手的疏忽。",
					"tint": Color(0.22, 0.16, 0.12),
					"glow": Color(0.95, 0.42, 0.12),
					"cam_zoom": 1.25,
				},
				{
					"start_s": 9.5, "end_s": 13.5,
					"caption": "一阵侧风掠过枯草，暗红火星在草根阴燃三十秒后骤然蹿起明火。",
					"sub": "浓烟贴地向东侧临建工棚扑去。",
					"tint": Color(0.28, 0.12, 0.06),
					"glow": Color(1.0, 0.50, 0.10),
					"cam_zoom": 1.48,
				},
				{
					"start_s": 13.5, "end_s": 16.0,
					"caption": "【定格证据】西侧路肩枯草带起火，东侧工棚距火锋不足 25 米。",
					"sub": "小北消防站警铃已响——5+1 泡沫主战车正在赶赴现场。",
					"tint": Color(0.35, 0.10, 0.05),
					"glow": Color(1.0, 0.35, 0.08),
					"cam_zoom": 1.62,
					"freeze_frame": true,
				},
			],
		}

	return {
		"id": "cg_house_heater",
		"title": "火因回溯 · 东巷 14 号老平房",
		"total_s": 18.0,
		"clue_key": "clue_house_origin",
		"clue_text": "先验线索：真正起火点是客厅角落贴近沙发的小太阳取暖器（非报警人误报的厨房），防盗门反锁且屋内有儿童。",
		"shots": [
			{
				"start_s": 0.0, "end_s": 5.0,
				"caption": "21:42 · 老城区东巷 14 号 · 寒冬夜间",
				"sub": "客厅一角，廉价石英管小太阳正对着潮湿外套烘烤。",
				"tint": Color(0.10, 0.14, 0.22),
				"glow": Color(0.95, 0.32, 0.08),
				"cam_zoom": 1.05,
			},
			{
				"start_s": 5.0, "end_s": 10.5,
				"caption": "外套衣角滑落搭在金属护网上，焦糊味混进暖气，卧室里的老人已经睡熟。",
				"sub": "没有坏人，只有一连串小疏忽的叠加。",
				"tint": Color(0.20, 0.10, 0.08),
				"glow": Color(1.0, 0.40, 0.08),
				"cam_zoom": 1.30,
			},
			{
				"start_s": 10.5, "end_s": 15.0,
				"caption": "化纤面料引燃真皮沙发，滚烫黑烟迅速贴顶涌向过道与两间卧室。",
				"sub": "楼外邻居看见厨房反光误以为厨房着火，拨通了 119。",
				"tint": Color(0.30, 0.09, 0.04),
				"glow": Color(1.0, 0.48, 0.12),
				"cam_zoom": 1.52,
			},
			{
				"start_s": 15.0, "end_s": 18.0,
				"caption": "【定格证据】客厅沙发起火 · 防盗门锁闭 · 上层烟气正向 600℃ 轰燃线逼近。",
				"sub": "记住这一帧——跳过它省下的 18 秒，到场后要多花两分钟找火点。",
				"tint": Color(0.38, 0.08, 0.04),
				"glow": Color(1.0, 0.30, 0.05),
				"cam_zoom": 1.65,
				"freeze_frame": true,
			},
		],
	}
