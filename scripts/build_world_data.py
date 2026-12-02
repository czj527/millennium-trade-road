#!/usr/bin/env python3
"""
Compile GeoNames cities5000.txt + admin1CodesASCII.txt into country-partitioned
bilingual (EN + Simplified ZH) JSON payloads for CN, US, and RU, plus
countries-meta.json summarizing town counts and economic belt definitions.

Outputs:
  - d:/taojin/public/data/towns-cn.json
  - d:/taojin/public/data/towns-us.json
  - d:/taojin/public/data/towns-ru.json
  - d:/taojin/public/data/countries-meta.json

Schema (CountryGeoPayload in src/types/geo.ts):
{
  "version": 1,
  "country": "CN" | "US" | "RU",
  "fields": ["id","en","zh","cc","adm","lon","lat","pop","tier","arch","belt","spec"],
  "towns": [[id, en, zh, cc, adm, lon, lat, pop, tier, arch, belt, spec], ...]
}
"""

import json
import math
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

SRC_DIR = r"C:\Users\czj\.gemini\antigravity\brain\0e940e15-1894-48e1-9e02-4cb5192cc103\scratch\geodata"
CITIES_TXT = os.path.join(SRC_DIR, "cities5000.txt")
ADMIN1_TXT = os.path.join(SRC_DIR, "admin1CodesASCII.txt")
OUT_DIR = r"d:\taojin\public\data"

TARGET_COUNTRIES = ("CN", "US", "RU")
FIELDS = ["id", "en", "zh", "cc", "adm", "lon", "lat", "pop", "tier", "arch", "belt", "spec"]

VALID_CN_SPECS = {
    "street_snacks",
    "bamboo_craft",
    "seasonal_fruit",
    "phone_accessories",
    "fresh_produce",
    "yiwu_sundries",
    "gan_charger",
    "artisan_tea",
    "insulated_tumbler",
    "designer_blindbox",
    "jingdezhen_porcelain",
    "hanfu_textile",
    "yunnan_coffee",
    "retro_ccd",
    "putian_sneakers",
    "folding_drone",
    "vintage_baijiu",
    "lfp_battery",
    "smart_projector",
    "compute_card",
}

BELT_DEFS = [
    # CN (8)
    {"id": "pearl-river", "country": "CN", "nameZh": "珠三角制造带", "nameEn": "Pearl River Delta"},
    {"id": "yangtze-delta", "country": "CN", "nameZh": "长三角智造带", "nameEn": "Yangtze River Delta"},
    {"id": "fujian-craft", "country": "CN", "nameZh": "闽赣匠造带", "nameEn": "Fujian & Jiangxi Craft Belt"},
    {"id": "bohai-tech", "country": "CN", "nameZh": "环渤海科创带", "nameEn": "Bohai Rim Tech Belt"},
    {"id": "southwest-tea", "country": "CN", "nameZh": "西南茶酒云仓带", "nameEn": "Southwest Tea & Cloud Belt"},
    {"id": "central-hub", "country": "CN", "nameZh": "华中九州通衢", "nameEn": "Central China Logistics Hub"},
    {"id": "northeast-agri", "country": "CN", "nameZh": "东北重工粮仓带", "nameEn": "Northeast Agri & Heavy Belt"},
    {"id": "northwest-silk", "country": "CN", "nameZh": "西北丝路走廊", "nameEn": "Northwest Silk Road Corridor"},
    # US (7)
    {"id": "silicon-west", "country": "US", "nameZh": "西海岸科创带", "nameEn": "Silicon West"},
    {"id": "wall-street-ne", "country": "US", "nameZh": "东北部金融走廊", "nameEn": "Wall Street Northeast"},
    {"id": "texas-corridor", "country": "US", "nameZh": "得州能源走廊", "nameEn": "Texas Energy Corridor"},
    {"id": "rust-belt-mfg", "country": "US", "nameZh": "五大湖制造带", "nameEn": "Rust Belt Manufacturing"},
    {"id": "midwest-agri", "country": "US", "nameZh": "中西部大粮仓", "nameEn": "Midwest Heartland"},
    {"id": "sun-belt-south", "country": "US", "nameZh": "南部阳光带", "nameEn": "Sun Belt South"},
    {"id": "pacific-nw", "country": "US", "nameZh": "太平洋西北带", "nameEn": "Pacific Northwest"},
    # RU (7)
    {"id": "moscow-ring", "country": "RU", "nameZh": "莫斯科中央圈", "nameEn": "Moscow Ring"},
    {"id": "baltic-nw", "country": "RU", "nameZh": "波罗的海西北港", "nameEn": "Baltic Northwest"},
    {"id": "urals-heavy", "country": "RU", "nameZh": "乌拉尔重工带", "nameEn": "Urals Heavy Industry"},
    {"id": "volga-mfg", "country": "RU", "nameZh": "伏尔加制造走廊", "nameEn": "Volga Manufacturing"},
    {"id": "siberia-energy", "country": "RU", "nameZh": "西伯利亚能源带", "nameEn": "Siberia Energy Belt"},
    {"id": "far-east-port", "country": "RU", "nameZh": "远东海港走廊", "nameEn": "Far East Maritime Corridor"},
    {"id": "south-agri", "country": "RU", "nameZh": "南俄黑土粮仓", "nameEn": "Southern Black-Earth Agri"},
]
VALID_BELT_IDS = {b["id"] for b in BELT_DEFS}

# Exact admin1 -> EconomicBeltId mappings
CN_ADM1_TO_BELT = {
    "30": "pearl-river",   # Guangdong
    "16": "pearl-river",   # Guangxi
    "31": "pearl-river",   # Hainan
    "23": "yangtze-delta", # Shanghai
    "02": "yangtze-delta", # Zhejiang
    "04": "yangtze-delta", # Jiangsu
    "01": "yangtze-delta", # Anhui
    "07": "fujian-craft",  # Fujian
    "03": "fujian-craft",  # Jiangxi
    "22": "bohai-tech",    # Beijing
    "28": "bohai-tech",    # Tianjin
    "10": "bohai-tech",    # Hebei
    "25": "bohai-tech",    # Shandong
    "24": "bohai-tech",    # Shanxi
    "32": "southwest-tea", # Sichuan
    "33": "southwest-tea", # Chongqing
    "29": "southwest-tea", # Yunnan
    "18": "southwest-tea", # Guizhou
    "14": "southwest-tea", # Tibet
    "09": "central-hub",   # Henan
    "12": "central-hub",   # Hubei
    "11": "central-hub",   # Hunan
    "19": "northeast-agri",# Liaoning
    "05": "northeast-agri",# Jilin
    "08": "northeast-agri",# Heilongjiang
    "26": "northwest-silk",# Shaanxi
    "15": "northwest-silk",# Gansu
    "06": "northwest-silk",# Qinghai
    "21": "northwest-silk",# Ningxia
    "13": "northwest-silk",# Xinjiang
}

US_ADM1_TO_BELT = {
    "CA": "silicon-west", "NV": "silicon-west", "AZ": "silicon-west",
    "UT": "silicon-west", "CO": "silicon-west", "NM": "silicon-west", "HI": "silicon-west",
    "NY": "wall-street-ne", "NJ": "wall-street-ne", "MA": "wall-street-ne",
    "CT": "wall-street-ne", "PA": "wall-street-ne", "DE": "wall-street-ne",
    "MD": "wall-street-ne", "DC": "wall-street-ne", "RI": "wall-street-ne",
    "NH": "wall-street-ne", "VT": "wall-street-ne", "ME": "wall-street-ne",
    "TX": "texas-corridor", "OK": "texas-corridor",
    "MI": "rust-belt-mfg", "OH": "rust-belt-mfg", "IL": "rust-belt-mfg",
    "IN": "rust-belt-mfg", "WI": "rust-belt-mfg",
    "MN": "midwest-agri", "IA": "midwest-agri", "MO": "midwest-agri",
    "KS": "midwest-agri", "NE": "midwest-agri", "SD": "midwest-agri",
    "ND": "midwest-agri", "MT": "midwest-agri", "WY": "midwest-agri",
    "FL": "sun-belt-south", "GA": "sun-belt-south", "NC": "sun-belt-south",
    "SC": "sun-belt-south", "VA": "sun-belt-south", "TN": "sun-belt-south",
    "AL": "sun-belt-south", "MS": "sun-belt-south", "LA": "sun-belt-south",
    "AR": "sun-belt-south", "KY": "sun-belt-south", "WV": "sun-belt-south",
    "WA": "pacific-nw", "OR": "pacific-nw", "ID": "pacific-nw", "AK": "pacific-nw",
}

RU_ADM1_TO_BELT = {
    # moscow-ring
    "48": "moscow-ring", "47": "moscow-ring", "77": "moscow-ring", "88": "moscow-ring",
    "83": "moscow-ring", "62": "moscow-ring", "76": "moscow-ring", "25": "moscow-ring",
    "69": "moscow-ring", "10": "moscow-ring", "56": "moscow-ring", "41": "moscow-ring",
    "09": "moscow-ring", "43": "moscow-ring", "72": "moscow-ring", "86": "moscow-ring",
    "21": "moscow-ring", "37": "moscow-ring",
    # baltic-nw
    "66": "baltic-nw", "42": "baltic-nw", "23": "baltic-nw", "60": "baltic-nw",
    "52": "baltic-nw", "28": "baltic-nw", "49": "baltic-nw", "06": "baltic-nw",
    "85": "baltic-nw", "34": "baltic-nw", "50": "baltic-nw",
    # urals-heavy
    "71": "urals-heavy", "13": "urals-heavy", "90": "urals-heavy", "40": "urals-heavy",
    "78": "urals-heavy", "32": "urals-heavy", "87": "urals-heavy", "08": "urals-heavy",
    "55": "urals-heavy",
    # volga-mfg
    "51": "volga-mfg", "73": "volga-mfg", "65": "volga-mfg", "67": "volga-mfg",
    "84": "volga-mfg", "81": "volga-mfg", "57": "volga-mfg", "80": "volga-mfg",
    "16": "volga-mfg", "45": "volga-mfg", "46": "volga-mfg", "33": "volga-mfg",
    # siberia-energy
    "53": "siberia-energy", "54": "siberia-energy", "75": "siberia-energy", "29": "siberia-energy",
    "04": "siberia-energy", "03": "siberia-energy", "91": "siberia-energy", "31": "siberia-energy",
    "79": "siberia-energy", "20": "siberia-energy", "11": "siberia-energy", "93": "siberia-energy",
    # far-east-port
    "59": "far-east-port", "30": "far-east-port", "05": "far-east-port", "89": "far-east-port",
    "64": "far-east-port", "44": "far-east-port", "92": "far-east-port", "15": "far-east-port",
    "63": "far-east-port",
    # south-agri
    "38": "south-agri", "61": "south-agri", "70": "south-agri", "07": "south-agri",
    "24": "south-agri", "01": "south-agri", "17": "south-agri", "12": "south-agri",
    "19": "south-agri", "68": "south-agri", "22": "south-agri", "27": "south-agri",
}

CJK_RE = re.compile(r"^[\u4e00-\u9fff·\-]{2,16}$")

# Traditional / Japanese Kyujitai -> Simplified Chinese character normalization map
TRAD_TO_SIMP = str.maketrans({
    "廣": "广", "東": "东", "華": "华", "國": "国", "漢": "汉", "縣": "县", "鎮": "镇",
    "區": "区", "臺": "台", "灣": "湾", "門": "门", "關": "关", "蘭": "兰", "龍": "龙",
    "馬": "马", "鳥": "鸟", "魚": "鱼", "鳳": "凤", "萬": "万", "與": "与", "為": "为",
    "無": "无", "來": "来", "時": "时", "會": "会", "發": "发", "實": "实", "業": "业",
    "經": "经", "濟": "济", "機": "机", "電": "电", "學": "学", "體": "体", "號": "号",
    "長": "长", "張": "张", "陳": "陈", "黃": "黄", "趙": "赵", "劉": "刘", "楊": "杨",
    "吳": "吴", "鄭": "郑", "謝": "谢", "羅": "罗", "許": "许", "韓": "韩", "馮": "冯",
    "鄧": "邓", "蕭": "萧", "蔣": "蒋", "葉": "叶", "蘇": "苏", "盧": "卢", "鍾": "钟",
    "陸": "陆", "範": "范", "韋": "韦", "鄒": "邹", "嚴": "严", "賴": "赖", "湯": "汤",
    "溫": "温", "陽": "阳", "陰": "阴", "雲": "云", "靈": "灵", "慶": "庆", "寧": "宁",
    "荊": "荆", "棗": "枣", "饒": "饶", "綿": "绵", "撫": "抚", "欽": "钦",
    "內": "内", "營": "营", "営": "营", "崗": "岗", "峽": "峡", "懷": "怀",
    "懐": "怀", "婁": "娄", "嶺": "岭", "綏": "绥", "廬": "庐", "鉄": "铁",
    "雙": "双", "雞": "鸡", "麗": "丽", "濱": "滨", "瀋": "沈", "滬": "沪", "濰": "潍", "順": "顺", "義": "义",
    "烏": "乌", "達": "达", "爾": "尔", "薩": "萨", "庫": "库", "麥": "麦", "賓": "宾",
    "単": "单", "県": "县", "広": "广", "桜": "樱", "尭": "尧", "渋": "涩",
    "車": "车", "熱": "热", "圖": "图", "紐": "纽", "約": "约", "倫": "伦", "頓": "顿",
    "聖": "圣", "亞": "亚", "奧": "奥", "納": "纳", "維": "维", "萊": "莱", "貝": "贝",
    "費": "费", "麗": "丽", "寶": "宝", "豐": "丰", "壽": "寿", "連": "连", "遼": "辽",
    "興": "兴", "鶴": "鹤", "齊": "齐", "魯": "鲁", "晉": "晋", "陝": "陕", "贛": "赣",
    "閩": "闽", "粵": "粤", "瓊": "琼", "貴": "贵", "銀": "银", "銅": "铜", "鐵": "铁",
    "錫": "锡", "錦": "锦", "鋼": "钢", "錢": "钱", "開": "开", "間": "间", "閣": "阁",
    "險": "险", "隨": "随", "隱": "隐", "雙": "双", "雞": "鸡", "離": "离", "難": "难",
    "靜": "静", "韻": "韵", "響": "响", "頁": "页", "頂": "顶", "領": "领", "頭": "头",
    "題": "题", "顏": "颜", "額": "额", "風": "风", "飛": "飞", "飯": "饭", "飲": "饮",
    "館": "馆", "馳": "驰", "驅": "驱", "駐": "驻", "駝": "驼", "騰": "腾", "驚": "惊",
    "鮮": "鲜", "鳴": "鸣", "鴻": "鸿", "鵝": "鹅", "鷹": "鹰", "點": "点", "黨": "党",
    "龜": "龟", "邊": "边", "紅": "红", "綠": "绿", "藍": "蓝", "紫": "紫", "網": "网",
    "線": "线", "緯": "纬", "織": "织", "繪": "绘", "統": "统", "維": "维", "總": "总",
    "績": "绩", "結": "结", "絕": "绝", "繼": "继", "續": "续", "華": "华", "莊": "庄",
    "蓮": "莲", "蓉": "蓉", "蘇": "苏", "蘆": "芦", "藥": "药", "藝": "艺", "衛": "卫",
    "衝": "冲", "裝": "装", "裏": "里", "裡": "里", "補": "补", "複": "复", "見": "见",
    "觀": "观", "視": "视", "覽": "览", "親": "亲", "角": "角", "解": "解", "言": "言",
    "計": "计", "訊": "讯", "記": "记", "設": "设", "許": "许", "訴": "诉", "診": "诊",
    "詞": "词", "試": "试", "詩": "诗", "話": "话", "該": "该", "詳": "详", "語": "语",
    "說": "说", "讀": "读", "調": "调", "談": "谈", "請": "请", "諸": "诸", "諾": "诺",
    "證": "证", "識": "识", "譯": "译", "議": "议", "護": "护", "譽": "誉", "讓": "让",
    "谷": "谷", "豐": "丰", "負": "负", "財": "财", "貢": "贡", "貨": "货", "貧": "贫",
    "購": "购", "貯": "贮", "貫": "贯", "貼": "贴", "貿": "贸", "賀": "贺", "資": "资",
    "賈": "贾", "賞": "赏", "賢": "贤", "賦": "赋", "質": "质", "賴": "赖", "賺": "赚",
    "賽": "赛", "贈": "赠", "贊": "赞", "贏": "赢", "赤": "赤", "赫": "赫", "趙": "赵",
    "躍": "跃", "軍": "军", "軒": "轩", "軟": "软", "輝": "辉", "輩": "辈", "輪": "轮",
    "輕": "轻", "載": "载", "輸": "输", "轉": "转", "辦": "办", "辭": "辞", "農": "农",
    "運": "运", "過": "过", "道": "道", "遠": "远", "適": "适", "選": "选", "遺": "遗",
    "遼": "辽", "還": "还", "邁": "迈", "鄧": "邓", "郵": "邮", "鄉": "乡", "鄰": "邻",
    "醫": "医", "採": "采", "釋": "释", "鐘": "钟", "鏡": "镜", "長": "长", "門": "门",
    "閃": "闪", "閉": "闭", "閒": "闲", "閣": "阁", "閱": "阅", "隊": "队", "階": "阶",
    "際": "际", "障": "障", "雙": "双", "雜": "杂", "雞": "鸡", "離": "离", "難": "难",
    "雪": "雪", "雲": "云", "零": "零", "雷": "雷", "電": "电", "需": "需", "震": "震",
    "靈": "灵", "靜": "静", "靠": "靠", "面": "面", "韓": "韩", "響": "响", "頂": "顶",
    "項": "项", "順": "顺", "須": "须", "預": "预", "領": "领", "頭": "头", "題": "题",
    "額": "额", "顏": "颜", "願": "愿", "類": "类", "顧": "顾", "顯": "显", "風": "风",
    "飄": "飘", "飛": "飞", "飢": "饥", "飯": "饭", "飲": "饮", "飽": "饱", "飾": "饰",
    "養": "养", "餐": "餐", "餘": "余", "館": "馆", "駐": "驻", "駿": "骏", "騎": "骑",
    "騙": "骗", "騷": "骚", "驅": "驱", "驗": "验", "驚": "惊", "體": "体", "髮": "发",
    "鬧": "闹", "鬱": "郁", "魚": "鱼", "魯": "鲁", "鮮": "鲜", "鯉": "鲤", "鯨": "鲸",
    "鳥": "鸟", "鳳": "凤", "鳴": "鸣", "鴉": "鸦", "鴨": "鸭", "鴻": "鸿", "鵝": "鹅",
    "鶴": "鹤", "鷹": "鹰", "鹽": "盐", "麗": "丽", "麥": "麦", "麵": "面", "麻": "麻",
    "黃": "黄", "黎": "黎", "黑": "黑", "默": "默", "點": "点", "黨": "党", "齊": "齐",
    "齒": "齿", "龍": "龙", "龐": "庞", "龔": "龚", "龜": "龟",
    # Japanese Shinjitai characters occasionally in GeoNames alts
    "仏": "佛", "沢": "泽", "浜": "滨", "広": "广", "栄": "荣", "楽": "乐", "桜": "樱",
    "駅": "站", "県": "县", "徳": "德", "児": "儿", "団": "团", "図": "图", "売": "卖",
    "変": "变", "実": "实", "対": "对", "庁": "厅", "応": "应", "戦": "战", "戸": "户",
    "払": "拂", "抜": "拔", "択": "择", "担": "担", "拠": "据", "拡": "扩", "挙": "举",
    "挟": "挟", "捜": "搜", "揺": "摇", "摂": "摄", "収": "收", "叙": "叙", "斉": "齐",
    "断": "断", "旧": "旧", "昼": "昼", "暁": "晓", "暑": "暑", "暦": "历", "条": "条",
    "来": "来", "枢": "枢", "架": "架", "枠": "枠", "校": "校", "株": "株", "梅": "梅",
    "検": "检", "権": "权", "横": "横", "欠": "欠", "歩": "步", "残": "残", "気": "气",
    "決": "决", "没": "没", "浄": "净", "浅": "浅", "済": "济", "渋": "涩", "満": "满",
    "演": "演", "潜": "潜", "滝": "瀑", "湾": "湾", "点": "点", "焼": "烧", "煙": "烟",
    "独": "独", "狭": "狭", "猟": "猎", "獣": "兽", "献": "献", "発": "发", "盗": "盗",
    "尽": "尽", "真": "真", "砕": "碎", "礼": "礼", "社": "社", "祈": "祈", "祖": "祖",
    "神": "神", "祥": "祥", "福": "福", "称": "称", "秘": "秘", "税": "税", "穂": "穗",
    "穏": "稳", "突": "突", "窓": "窗", "立": "立", "竜": "龙", "章": "章", "端": "端",
    "粋": "粹", "精": "精", "系": "系", "経": "经", "絵": "绘", "継": "继", "続": "续",
    "縄": "绳", "総": "总", "緑": "绿", "縁": "缘", "県": "县", "縦": "纵", "繊": "纤",
    "缶": "罐", "翻": "翻", "聴": "听", "脳": "脑", "臓": "脏", "臨": "临", "舎": "舍",
    "舗": "铺", "舞": "舞", "芸": "艺", "茎": "茎", "荘": "庄", "著": "著", "蔵": "藏",
    "薫": "薰", "薬": "药", "虚": "虚", "虫": "虫", "蛮": "蛮", "衛": "卫", "装": "装",
    "裏": "里", "覚": "觉", "覧": "览", "観": "观", "訳": "译", "証": "证", "読": "读",
    "諸": "诸", "譲": "让", "豊": "丰", "賛": "赞", "転": "转", "軽": "轻", "辞": "辞",
    "辺": "边", "込": "入", "遅": "迟", "還": "还", "郵": "邮", "郷": "乡", "酔": "醉",
    "醸": "酿", "釈": "释", "鉄": "铁", "鉱": "矿", "銭": "钱", "鋳": "铸", "鋼": "钢",
    "鎮": "镇", "関": "关", "闘": "斗", "陥": "陷", "随": "随", "隠": "隐", "雑": "杂",
    "霊": "灵", "静": "静", "響": "响", "顕": "显", "頼": "赖", "顔": "颜", "騒": "骚",
    "駆": "驱", "駅": "站", "験": "验", "髪": "发", "鶏": "鸡", "黒": "黑", "黙": "默",
    "齢": "龄", "庄": "庄", "荘": "庄", "渕": "渊", "亀": "龟", "亜": "亚", "壌": "壤",
    "姫": "姬", "媛": "媛", "桜": "樱", "渓": "溪", "蛍": "萤", "鉄": "铁", "関": "关",
    "阪": "阪", "宮": "宫", "崎": "崎",
})

TRAD_CHARS_SET = set(TRAD_TO_SIMP.keys()) - set(TRAD_TO_SIMP.values())

# Curated CN Tier 1 & Tier 2 cities (keyed by GeoNames ID or (ascii_lower, adm1))
# Format: gid -> (en, zh, tier, arch, spec)
CN_CURATED_BY_ID = {
    # Tier 1 CN National/Global Hubs (8)
    1796236: ("Shanghai", "上海", 1, 5, "lfp_battery"),
    1816670: ("Beijing", "北京", 1, 5, "compute_card"),
    1795565: ("Shenzhen", "深圳", 1, 5, "gan_charger"),
    1809858: ("Guangzhou", "广州", 1, 4, "yiwu_sundries"),
    1815286: ("Chengdu", "成都", 1, 5, "smart_projector"),
    1808926: ("Hangzhou", "杭州", 1, 3, "artisan_tea"),
    1791247: ("Wuhan", "武汉", 1, 5, "lfp_battery"),
    1814906: ("Chongqing", "重庆", 1, 5, "folding_drone"),

    # Tier 2 CN Famous Trading Towns & Specialty Cities (49)
    1814870: ("Yiwu", "义乌", 2, 2, "yiwu_sundries"),
    1806696: ("Humen", "虎门", 2, 2, "putian_sneakers"),
    1805680: ("Jingdezhen", "景德镇", 2, 1, "jingdezhen_porcelain"),
    1794209: ("Pu'er", "普洱", 2, 0, "yunnan_coffee"),
    1806097: ("Ningde", "宁德", 2, 2, "lfp_battery"),
    1812545: ("Dongguan", "东莞", 2, 2, "designer_blindbox"),
    1809461: ("Guiyang", "贵阳", 2, 3, "compute_card"),
    1814093: ("Dali", "大理", 2, 1, "artisan_tea"),
    1790848: ("Wuzhen", "乌镇", 2, 1, "hanfu_textile"),
    1798449: ("Putian", "莆田", 2, 2, "putian_sneakers"),
    1797353: ("Quanzhou", "泉州", 2, 4, "putian_sneakers"),
    1790645: ("Xiamen", "厦门", 2, 4, "artisan_tea"),
    1810821: ("Fuzhou", "福州", 2, 4, "artisan_tea"),
    1790437: ("Zhuhai", "珠海", 2, 4, "folding_drone"),
    1811103: ("Foshan", "佛山", 2, 2, "insulated_tumbler"),
    6986104: ("Zhongshan", "中山", 2, 2, "gan_charger"),
    1795940: ("Shantou", "汕头", 2, 4, "designer_blindbox"),
    1806776: ("Huizhou", "惠州", 2, 2, "lfp_battery"),
    1815395: ("Chaozhou", "潮州", 2, 1, "jingdezhen_porcelain"),
    1806408: ("Yangjiang", "阳江", 2, 2, "yiwu_sundries"),
    1886760: ("Suzhou", "苏州", 2, 2, "hanfu_textile"),
    1785623: ("Kunshan", "昆山", 2, 2, "gan_charger"),
    1799962: ("Nanjing", "南京", 2, 3, "hanfu_textile"),
    1790923: ("Wuxi", "无锡", 2, 2, "retro_ccd"),
    1815456: ("Changzhou", "常州", 2, 2, "lfp_battery"),
    1799397: ("Ningbo", "宁波", 2, 4, "insulated_tumbler"),
    1791388: ("Wenzhou", "温州", 2, 2, "putian_sneakers"),
    8400694: ("Taizhou", "台州", 2, 2, "retro_ccd"),
    1795855: ("Shaoxing", "绍兴", 2, 1, "vintage_baijiu"),
    1808722: ("Hefei", "合肥", 2, 2, "compute_card"),
    1815577: ("Changsha", "长沙", 2, 3, "smart_projector"),
    1784658: ("Zhengzhou", "郑州", 2, 3, "gan_charger"),
    1801792: ("Luoyang", "洛阳", 2, 1, "hanfu_textile"),
    1797929: ("Qingdao", "青岛", 2, 4, "fresh_produce"),
    1787093: ("Yantai", "烟台", 2, 4, "fresh_produce"),
    1785286: ("Zibo", "淄博", 2, 1, "jingdezhen_porcelain"),
    1791681: ("Weifang", "潍坊", 2, 0, "fresh_produce"),
    1805753: ("Jinan", "济南", 2, 3, "smart_projector"),
    1792947: ("Tianjin", "天津", 2, 4, "yiwu_sundries"),
    1814087: ("Dalian", "大连", 2, 4, "fresh_produce"),
    2034937: ("Shenyang", "沈阳", 2, 3, "lfp_battery"),
    2037013: ("Harbin", "哈尔滨", 2, 3, "fresh_produce"),
    2038180: ("Changchun", "长春", 2, 2, "lfp_battery"),
    1790630: ("Xi'an", "西安", 2, 3, "hanfu_textile"),
    1804651: ("Kunming", "昆明", 2, 3, "yunnan_coffee"),
    1813253: ("Lijiang", "丽江", 2, 1, "yunnan_coffee"),
    1786770: ("Yibin", "宜宾", 2, 2, "vintage_baijiu"),
    1801729: ("Luzhou", "泸州", 2, 2, "vintage_baijiu"),
    1529102: ("Urumqi", "乌鲁木齐", 2, 3, "fresh_produce"),
    1280849: ("Kashgar", "喀什", 2, 1, "fresh_produce"),
    1280737: ("Lhasa", "拉萨", 2, 1, "artisan_tea"),
    1809078: ("Haikou", "海口", 2, 4, "yunnan_coffee"),
    1796556: ("Sanya", "三亚", 2, 4, "fresh_produce"),
    1799869: ("Nanning", "南宁", 2, 3, "fresh_produce"),
    1800163: ("Nanchang", "南昌", 2, 3, "retro_ccd"),
    1793511: ("Taiyuan", "太原", 2, 3, "vintage_baijiu"),
    1804430: ("Lanzhou", "兰州", 2, 3, "street_snacks"),
    1795270: ("Shijiazhuang", "石家庄", 2, 3, "yiwu_sundries"),
    2036892: ("Hohhot", "呼和浩特", 2, 3, "fresh_produce"),
    1793346: ("Tangshan", "唐山", 2, 2, "lfp_battery"),
    1794903: ("Shiyan", "十堰", 2, 2, "lfp_battery"),
    1786657: ("Yinchuan", "银川", 2, 3, "fresh_produce"),
    1803318: ("Linyi", "临沂", 2, 2, "yiwu_sundries"),
    1816971: ("Baoding", "保定", 2, 2, "hanfu_textile"),
    1790842: ("Wuzhong", "吴忠", 2, 0, "fresh_produce"),
    13512505: ("Lvliang", "吕梁", 2, 0, "fresh_produce"),
    11995100: ("Bazhong", "巴中", 2, 0, "fresh_produce"),
    1785725: ("Yunfu", "云浮", 2, 1, "jingdezhen_porcelain"),
    # Upgrade Daliang (Shunde urban seat) directly to Shunde so there are no overlapping pins
    1814082: ("Shunde", "顺德", 2, 2, "insulated_tumbler"),
    # Fix famous Chinese municipalities & county-level cities mislabeled by street/historic seat names
    1805618: ("Tianmen", "天门", 2, 2, "hanfu_textile"),
    1790371: ("Xiantao", "仙桃", 2, 2, "yiwu_sundries"),
    1786067: ("Qianjiang", "潜江", 2, 0, "fresh_produce"),
    1790587: ("Xiangyang", "襄阳", 2, 3, "lfp_battery"),
    1798473: ("Puqi / Chibi", "赤壁", 3, 1, "artisan_tea"),
    1807112: ("Huanggang", "黄冈", 2, 3, "fresh_produce"),
    1789137: ("Honghu", "洪湖", 3, 0, "fresh_produce"),
    1886762: ("Zhoushan", "舟山", 2, 4, "fresh_produce"),
    1806535: ("Huzhou", "湖州", 2, 1, "bamboo_craft"),
    1792621: ("Tongling", "铜陵", 2, 2, ""),
    1813206: ("Daye", "大冶", 3, 2, ""),
    7283386: ("Changshu", "常熟", 2, 2, "hanfu_textile"),
    1808956: ("Changzhi", "长治", 2, 3, ""),
    1786455: ("Yishui", "沂水", 3, 0, "seasonal_fruit"),
    1789176: ("Feicheng", "肥城", 3, 0, "seasonal_fruit"),
    1809412: ("Yongkang", "永康", 2, 2, "insulated_tumbler"),
    1788268: ("Shishou", "石首", 3, 0, "fresh_produce"),
    2037222: ("Gongzhuling", "公主岭", 3, 0, "fresh_produce"),
    1791706: ("Zichang", "子长", 3, 0, "seasonal_fruit"),
    2037930: ("Da'an", "大安", 3, 0, "fresh_produce"),
    1816406: ("Lanling", "兰陵", 3, 0, "fresh_produce"),
    1804645: ("Pingyang", "平阳", 3, 1, "bamboo_craft"),
    1787646: ("Wuqing", "武清", 3, 2, ""),
    1798900: ("Pengze", "彭泽", 3, 0, "fresh_produce"),
    1816028: ("Weining", "威宁", 3, 0, "seasonal_fruit"),
    1818051: ("Hongjiang", "洪江", 3, 0, "seasonal_fruit"),
    1808747: ("Fengfeng", "峰峰", 3, 2, ""),
    2036670: ("Fulaerji", "富拉尔基", 3, 2, ""),
    1815667: ("Xinjian", "新建", 3, 3, ""),
    13527051: ("Lhuenzhub", "林周", 3, 0, ""),
    13527052: ("Chengguan", "城关区", 3, 3, ""),
    1815463: ("Yuanqu", "垣曲", 3, 0, ""),
}

# Hand-injected famous Chinese trading towns absent from GeoNames cities5000 (or disambiguated)
CN_EXTRA_TOWNS = [
    # (id, en, zh, cc, adm, lon, lat, pop, tier, arch, belt, spec)
    (9900005, "Caoxian", "曹县", "CN", "Shandong", 115.542, 34.823, 1380000, 2, 1, "bohai-tech", "hanfu_textile"),
    (9900006, "Danyang", "丹阳", "CN", "Jiangsu", 119.606, 32.009, 988000, 2, 2, "yangtze-delta", "yiwu_sundries"),
    (9900008, "Anxi", "安溪", "CN", "Fujian", 118.187, 25.056, 1003000, 2, 0, "fujian-craft", "artisan_tea"),
    (9900016, "Renhuai (Maotai)", "仁怀茅台镇", "CN", "Guizhou", 106.382, 27.855, 655000, 2, 1, "southwest-tea", "vintage_baijiu"),
    (9900007, "Guzhen", "古镇", "CN", "Guangdong", 113.192, 22.614, 240000, 3, 2, "pearl-river", "gan_charger"),
    (9900003, "Hengdian", "横店", "CN", "Zhejiang", 120.305, 29.163, 220000, 3, 1, "yangtze-delta", "designer_blindbox"),
    (9900004, "Shaxian", "沙县", "CN", "Fujian", 117.792, 26.397, 250000, 3, 0, "fujian-craft", "fresh_produce"),
    (9900009, "Wuyishan", "武夷山", "CN", "Fujian", 118.035, 27.756, 260000, 3, 1, "fujian-craft", "artisan_tea"),
    (9900010, "Mohe", "漠河", "CN", "Heilongjiang", 122.536, 52.972, 54000, 3, 0, "northeast-agri", "fresh_produce"),
    (9900014, "Anji", "安吉", "CN", "Zhejiang", 119.680, 30.638, 586000, 3, 0, "yangtze-delta", "artisan_tea"),
    (9900015, "Yixing", "宜兴", "CN", "Jiangsu", 119.823, 31.340, 1285000, 3, 1, "yangtze-delta", "jingdezhen_porcelain"),
]

# Curated US Tier 1 & Tier 2 hubs (by GeoNames ID -> (en, zh, tier, arch))
US_CURATED_BY_ID = {
    # Tier 1 US Hubs (6)
    5128581: ("New York City", "纽约", 1, 5),
    5368361: ("Los Angeles", "洛杉矶", 1, 4),
    4887398: ("Chicago", "芝加哥", 1, 5),
    4699066: ("Houston", "休斯敦", 1, 4),
    5391959: ("San Francisco", "旧金山", 1, 4),
    4164138: ("Miami", "迈阿密", 1, 4),

    # Tier 2 US Hubs (28) -> total 34 Tier 1/2 US hubs
    5392171: ("San Jose", "圣何塞", 2, 2),
    5809844: ("Seattle", "西雅图", 2, 4),
    4930956: ("Boston", "波士顿", 2, 4),
    4671654: ("Austin", "奥斯汀", 2, 2),
    4684888: ("Dallas", "达拉斯", 2, 3),
    4180439: ("Atlanta", "亚特兰大", 2, 3),
    5419384: ("Denver", "丹佛", 2, 3),
    5308655: ("Phoenix", "菲尼克斯", 2, 2),
    4560349: ("Philadelphia", "费城", 2, 3),
    5391811: ("San Diego", "圣地亚哥", 2, 4),
    4990729: ("Detroit", "底特律", 2, 2),
    5746545: ("Portland", "波特兰", 2, 3),
    5506956: ("Las Vegas", "拉斯维加斯", 2, 3),
    4140963: ("Washington", "华盛顿", 2, 5),
    4644585: ("Nashville", "纳什维尔", 2, 1),
    4335045: ("New Orleans", "新奥尔良", 2, 4),
    4460243: ("Charlotte", "夏洛特", 2, 3),
    5037649: ("Minneapolis", "明尼阿波利斯", 2, 3),
    4509177: ("Columbus", "哥伦布", 2, 3),
    4259418: ("Indianapolis", "印第安纳波利斯", 2, 2),
    4726206: ("San Antonio", "圣安东尼奥", 2, 3),
    4160021: ("Jacksonville", "杰克逊维尔", 2, 4),
    5206379: ("Pittsburgh", "匹兹堡", 2, 2),
    5150529: ("Cleveland", "克利夫兰", 2, 2),
    5780993: ("Salt Lake City", "盐湖城", 2, 3),
    5856195: ("Honolulu", "檀香山", 2, 4),
    5879400: ("Anchorage", "安克雷奇", 2, 4),
    4347778: ("Baltimore", "巴尔的摩", 2, 4),
}

# Curated RU Tier 1 & Tier 2 hubs (by GeoNames ID -> (en, zh, tier, arch))
RU_CURATED_BY_ID = {
    # Tier 1 RU Hubs (5)
    524901: ("Moscow", "莫斯科", 1, 5),
    498817: ("Saint Petersburg", "圣彼得堡", 1, 4),
    1496747: ("Novosibirsk", "新西伯利亚", 1, 5),
    1486209: ("Yekaterinburg", "叶卡捷琳堡", 1, 2),
    2013348: ("Vladivostok", "符拉迪沃斯托克", 1, 4),

    # Tier 2 RU Hubs (30) -> total 35 Tier 1/2 RU hubs
    520555: ("Nizhniy Novgorod", "下诺夫哥罗德", 2, 2),
    551487: ("Kazan", "喀山", 2, 3),
    1508291: ("Chelyabinsk", "车里雅宾斯克", 2, 2),
    1496153: ("Omsk", "鄂木斯克", 2, 2),
    499099: ("Samara", "萨马拉", 2, 2),
    501175: ("Rostov-on-Don", "顿河畔罗斯托夫", 2, 4),
    479561: ("Ufa", "乌法", 2, 2),
    1502026: ("Krasnoyarsk", "克拉斯诺亚尔斯克", 2, 2),
    472045: ("Voronezh", "沃罗涅日", 2, 3),
    472757: ("Volgograd", "伏尔加格勒", 2, 3),
    511196: ("Perm", "彼尔姆", 2, 2),
    542420: ("Krasnodar", "克拉斯诺达尔", 2, 0),
    498677: ("Saratov", "萨拉托夫", 2, 2),
    1488754: ("Tyumen", "秋明", 2, 2),
    482283: ("Tolyatti", "陶里亚蒂", 2, 2),
    554840: ("Izhevsk", "伊热夫斯克", 2, 2),
    1510853: ("Barnaul", "巴尔瑙尔", 2, 0),
    479123: ("Ulyanovsk", "乌里扬诺夫斯克", 2, 2),
    2023469: ("Irkutsk", "伊尔库茨克", 2, 3),
    2022890: ("Khabarovsk", "哈巴罗夫斯克", 2, 3),
    468902: ("Yaroslavl", "雅罗斯拉夫尔", 2, 1),
    532096: ("Makhachkala", "马哈奇卡拉", 2, 4),
    1489425: ("Tomsk", "托木斯克", 2, 3),
    515003: ("Orenburg", "奥伦堡", 2, 0),
    1503901: ("Kemerovo", "克麦罗沃", 2, 2),
    1496990: ("Novokuznetsk", "新库兹涅茨克", 2, 2),
    554234: ("Kaliningrad", "加里宁格勒", 2, 4),
    524305: ("Murmansk", "摩尔曼斯克", 2, 4),
    491422: ("Sochi", "索契", 2, 4),
    532288: ("Magnitogorsk", "马格尼托哥尔斯克", 2, 2),
    1490624: ("Surgut", "苏尔古特", 2, 2),
    2013159: ("Yakutsk", "雅库茨克", 2, 0),
    2025339: ("Chita", "赤塔", 2, 3),
    2014407: ("Ulan-Ude", "乌兰乌德", 2, 1),
    1497337: ("Norilsk", "诺里尔斯克", 2, 2),
    2119441: ("Yuzhno-Sakhalinsk", "南萨哈林斯克", 2, 4),
    2122104: ("Petropavlovsk-Kamchatsky", "堪察加彼得罗巴甫洛夫斯克", 2, 4),
    581049: ("Arkhangel'sk", "阿尔汉格尔斯克", 2, 4),
}

# Clean Simplified Chinese overrides for additional major US/RU/CN cities lacking clean alts
EXTRA_ZH_BY_KEY = {
    # US major cities with missing or Traditional-only GeoNames alts
    ("US", "fort worth"): "沃思堡",
    ("US", "el paso"): "埃尔帕索",
    ("US", "oklahoma city"): "俄克拉荷马城",
    ("US", "louisville"): "路易斯维尔",
    ("US", "memphis"): "孟菲斯",
    ("US", "albuquerque"): "阿尔伯克基",
    ("US", "sacramento"): "萨克拉门托",
    ("US", "kansas city"): "堪萨斯城",
    ("US", "long beach"): "长滩",
    ("US", "mesa"): "梅萨",
    ("US", "virginia beach"): "弗吉尼亚海滩",
    ("US", "tulsa"): "塔尔萨",
    ("US", "anaheim"): "阿纳海姆",
    ("US", "st. louis"): "圣路易斯",
    ("US", "cincinnati"): "辛辛那提",
    ("US", "raleigh"): "罗利",
    ("US", "omaha"): "奥马哈",
    ("US", "tampa"): "坦帕",
    ("US", "orlando"): "奥兰多",
    ("US", "buffalo"): "布法罗",
    ("US", "savannah"): "萨凡纳",
    ("US", "napa"): "纳帕",
    ("US", "palo alto"): "帕洛阿尔托",
    ("US", "cupertino"): "库比蒂诺",
    ("US", "redmond"): "雷德蒙德",
    ("US", "bentonville"): "本顿维尔",
    ("US", "lexington-fayette"): "列克星敦",
    ("US", "st. petersburg"): "圣彼得斯堡",
    ("US", "newport news"): "纽波特纽斯",
    ("US", "port saint lucie"): "圣卢西港",
    ("US", "aurora"): "奥罗拉",
    ("US", "cypress"): "赛普拉斯",
    ("US", "frisco"): "弗里斯科",
    # RU major cities with missing or Traditional-only GeoNames alts
    ("RU", "naberezhnyye chelny"): "卡马河畔切尔尼",
    ("RU", "lipetsk"): "利佩茨克",
    ("RU", "kirov"): "基洛夫",
    ("RU", "cheboksary"): "切博克萨雷",
    ("RU", "tula"): "图拉",
    ("RU", "kursk"): "库尔斯克",
    ("RU", "stavropol"): "斯塔夫罗波尔",
    ("RU", "bryansk"): "布良斯克",
    ("RU", "tver"): "特维尔",
    ("RU", "ivanovo"): "伊万诺沃",
    ("RU", "nizhny tagil"): "下塔吉尔",
    ("RU", "vladimir"): "弗拉基米尔",
    ("RU", "belgorod"): "别尔哥罗德",
    ("RU", "kaluga"): "卡卢加",
    ("RU", "smolensk"): "斯摩棱斯克",
    ("RU", "volzhsky"): "伏尔加斯基",
    ("RU", "saransk"): "萨兰斯克",
    ("RU", "cherepovets"): "切列波韦茨",
    ("RU", "vologda"): "沃洛格达",
    ("RU", "kurgan"): "库尔干",
    ("RU", "vladikavkaz"): "弗拉季高加索",
    ("RU", "orel"): "奥廖尔",
    ("RU", "grozny"): "格罗兹尼",
    ("RU", "yoshkar-ola"): "约什卡尔奥拉",
    ("RU", "novorossiysk"): "新罗西斯克",
    ("RU", "nalchik"): "纳尔奇克",
    ("RU", "staryy oskol"): "旧奥斯科尔",
    ("RU", "prokop'yevsk"): "普罗科皮耶夫斯克",
    ("RU", "zelenograd"): "泽列诺格勒",
    ("RU", "engels"): "恩格斯城",
    ("RU", "ryazan'"): "梁赞",
    ("RU", "astrakhan"): "阿斯特拉罕",
    ("RU", "penza"): "奔萨",
    ("RU", "petrozavodsk"): "彼得罗扎沃茨克",
    ("RU", "syktyvkar"): "瑟克特夫卡尔",
    ("RU", "veliky novgorod"): "大诺夫哥罗德",
    ("RU", "pskov"): "普斯科夫",
    ("RU", "blagoveshchensk"): "布拉戈维申斯克",
    ("RU", "birobidzhan"): "比罗比赞",
    ("RU", "komsomolsk-on-amur"): "阿穆尔河畔共青城",
    ("RU", "magadan"): "马加丹",
    ("RU", "anadyr"): "阿纳德尔",
    ("RU", "bratsk"): "布拉茨克",
    ("RU", "nizhnevartovsk"): "下瓦尔托夫斯克",
    ("RU", "nakhodka"): "纳霍德卡",
    # CN disambiguations / missing
    ("CN", "bao'an"): "宝安",
    ("CN", "songjiang"): "松江",
    ("CN", "pudong"): "浦东",
}

# Skip NYC boroughs (covered by New York City) & duplicate/overlapping GeoNames records
SKIP_GIDS = {
    5110302,  # Brooklyn
    5133273,  # Queens
    5125771,  # Manhattan
    5110266,  # The Bronx
    5139568,  # Staten Island
    13308625, # Shenzhen City Centre (duplicates Shenzhen)
    1795566,  # Shenzhen (Xinyi small town, avoids name collision with Shenzhen metropolis)
    1904079,  # Anxi (Chongqing small town, avoids name collision with Anxi Fujian)
}


def load_admin1():
    adm = {}
    with open(ADMIN1_TXT, encoding="utf-8") as f:
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) >= 3:
                adm[p[0]] = p[2]
    return adm


def load_nbs_zh_sets():
    """Load official NBS Mainland Simplified Chinese city & county/district names from pcas.json."""
    cities = set()
    counties = set()
    all_names = set()
    pcas_path = os.path.join(SRC_DIR, "pcas.json")
    if not os.path.exists(pcas_path):
        return cities, counties, all_names

    with open(pcas_path, encoding="utf-8") as f:
        pcas = json.load(f)

    def add_bare(s, target_set):
        target_set.add(s)
        all_names.add(s)
        for suf in ("自治州", "地区", "市", "县", "区", "盟"):
            if len(s) > len(suf) + 1 and s.endswith(suf):
                b = s[:-len(suf)]
                target_set.add(b)
                all_names.add(b)
                break

    for prov, c_dict in pcas.items():
        add_bare(prov, cities)
        if not isinstance(c_dict, dict):
            continue
        for c_name, a_dict in c_dict.items():
            if c_name not in ("市辖区", "县", "省直辖县级行政区划", "自治区直辖县级行政区划"):
                add_bare(c_name, cities)
            if not isinstance(a_dict, dict):
                continue
            for a_name, streets in a_dict.items():
                if a_name not in ("市辖区", "县"):
                    add_bare(a_name, counties)
                if isinstance(streets, list):
                    for st in streets:
                        all_names.add(st)
    return cities, counties, all_names


def load_cn_dump_lookup():
    """Build fast O(1) name + spatial lookup from GeoNames CN.txt for resolving missing CN zh names."""
    cn_txt = os.path.join(SRC_DIR, "cn_dump", "CN.txt")
    if not os.path.exists(cn_txt):
        return {}, {}
    cjk_any = re.compile(r"[\u4e00-\u9fff]")
    by_norm = defaultdict(list)
    grid = defaultdict(list)
    with open(cn_txt, encoding="utf-8") as f:
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) < 12:
                continue
            fc = p[7]
            if not (fc in ("ADM2", "ADM3", "ADM4") or fc.startswith("PPL")):
                continue
            alts = p[3]
            if not (alts and cjk_any.search(alts)):
                continue
            lat = float(p[4])
            lon = float(p[5])
            item = (fc, lat, lon, p[1], p[2], alts)
            for nm in (p[1], p[2]):
                k = re.sub(r"[^a-z]", "", nm.lower())
                if k:
                    by_norm[k].append(item)
            gx = int(math.floor(lon * 5))
            gy = int(math.floor(lat * 5))
            grid[(gx, gy)].append(item)
    return by_norm, grid


def to_simplified(text):
    if not text:
        return ""
    return text.translate(TRAD_TO_SIMP)


def pick_zh_name(alts_str, cc, fcode="", nbs_cities=None, nbs_counties=None, nbs_all=None):
    if not alts_str:
        return ""
    cands = []
    for a in alts_str.split(","):
        a = a.strip()
        if CJK_RE.match(a):
            cands.append(a)
    if not cands:
        return ""

    # Known non-Mainland colloquial forms to strongly penalize when a standard alt exists
    COLLOQUIAL_NON_STD = ("三藩市", "聖荷西", "圣荷西", "海参崴", "海參崴", "伯力", "丰原", "豊原", "侯斯頓", "柯士甸", "沙加緬度")
    is_major_seat = fcode in ("PPLC", "PPLA", "PPLA2")
    is_county_seat = fcode in ("PPLA3", "ADM3")

    def score(s):
        sc = 0
        trad_hits = sum(1 for ch in s if ch in TRAD_CHARS_SET)
        sc -= trad_hits * 18
        if any(bad in s for bad in COLLOQUIAL_NON_STD):
            sc -= 30

        simp = to_simplified(s)
        bare = simp[:-1] if len(simp) >= 3 and simp.endswith(("市", "县", "区")) else simp

        if cc == "CN" and nbs_all:
            if s in nbs_all or simp in nbs_all:
                sc += 20
            if is_major_seat and nbs_cities and (bare in nbs_cities or simp in nbs_cities):
                sc += 80
            elif is_county_seat and nbs_counties and (bare in nbs_counties or simp in nbs_counties):
                sc += 65
            elif (bare in (nbs_cities or ())) or (bare in (nbs_counties or ())):
                sc += 35

        if cc == "CN" and (is_major_seat or is_county_seat):
            if s.endswith(("街道", "路", "道", "乡")):
                sc -= 45
            elif s.endswith("镇"):
                sc -= 12

        if 2 <= len(s) <= 4:
            sc += 8
        elif len(s) == 5:
            sc += 4
        if cc == "CN" and s.endswith("镇") and not (is_major_seat or is_county_seat):
            sc += 1
        return sc

    cands.sort(key=score, reverse=True)
    best = to_simplified(cands[0])
    if cc == "CN" and len(best) >= 3 and best.endswith("市"):
        bare = best[:-1]
        if len(bare) >= 2:
            best = bare
    return best


def assign_belt(cc, adm1, lon, lat):
    if cc == "CN":
        if adm1 == "20":  # Inner Mongolia: eastern vs western
            return "bohai-tech" if lon >= 111.0 else "northwest-silk"
        if adm1 in CN_ADM1_TO_BELT:
            return CN_ADM1_TO_BELT[adm1]
        # Coordinate fallback for CN
        if lat >= 40.5 and lon >= 118.5:
            return "northeast-agri"
        if lon < 103.5 and lat >= 33.0:
            return "northwest-silk"
        if lon < 109.0 and lat < 33.0:
            return "southwest-tea"
        if lat < 25.5 and lon >= 106.0:
            return "pearl-river"
        if lon >= 115.0 and 23.5 <= lat < 29.0:
            return "fujian-craft"
        if lon >= 115.0 and 29.0 <= lat < 34.5:
            return "yangtze-delta"
        if lat >= 34.5:
            return "bohai-tech"
        return "central-hub"

    if cc == "US":
        if adm1 in US_ADM1_TO_BELT:
            return US_ADM1_TO_BELT[adm1]
        if lon < -114.0 and lat >= 42.0:
            return "pacific-nw"
        if lon < -104.0:
            return "silicon-west"
        if lon < -94.0 and lat < 37.0:
            return "texas-corridor"
        if lon < -88.0 and lat >= 37.0:
            return "midwest-agri"
        if lat >= 40.0 and lon < -79.5:
            return "rust-belt-mfg"
        if lat < 37.0:
            return "sun-belt-south"
        return "wall-street-ne"

    if cc == "RU":
        if adm1 in RU_ADM1_TO_BELT:
            return RU_ADM1_TO_BELT[adm1]
        if lon >= 118.0:
            return "far-east-port"
        if lon >= 69.0:
            return "siberia-energy"
        if lon >= 52.0:
            return "urals-heavy"
        if lat < 48.0:
            return "south-agri"
        if lon < 35.0 and lat >= 56.0:
            return "baltic-nw"
        if lon >= 42.0:
            return "volga-mfg"
        return "moscow-ring"

    raise ValueError(f"Unsupported country code: {cc}")


def hash_int(n):
    x = (n * 2654435761) & 0xFFFFFFFF
    x ^= (x >> 16)
    return x


def infer_arch(gid, pop):
    h = hash_int(gid)
    if pop >= 3_500_000:
        return 5
    if pop >= 700_000:
        return 3 if (h % 3 != 0) else 2
    if pop >= 180_000:
        return [2, 3, 1, 2][h % 4]
    if pop >= 45_000:
        return [0, 1, 2, 3][h % 4]
    return [0, 0, 1, 0, 2][h % 5]


def compile_country_data():
    adm1_map = load_admin1()
    nbs_cities, nbs_counties, nbs_all = load_nbs_zh_sets()
    cn_by_norm, cn_grid = load_cn_dump_lookup()
    raw_by_cc = defaultdict(list)

    with open(CITIES_TXT, encoding="utf-8") as f:
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) < 15:
                continue
            cc = p[8]
            if cc not in TARGET_COUNTRIES:
                continue

            gid = int(p[0])
            fcode = p[7]
            if gid in SKIP_GIDS or fcode == "PPLX":
                continue

            name = p[1].strip()
            ascii_name = p[2].strip() or name
            alts = p[3]
            lat = round(float(p[4]), 4)
            lon = round(float(p[5]), 4)
            adm1 = p[10].strip()
            pop = int(p[14] or 0)
            adm_name = adm1_map.get(f"{cc}.{adm1}", adm1)

            belt = assign_belt(cc, adm1, lon, lat)
            tier = 3
            zh = ""
            arch = None
            spec = ""
            curated = False

            if cc == "CN" and gid in CN_CURATED_BY_ID:
                ascii_name, zh, tier, arch, spec = CN_CURATED_BY_ID[gid]
                curated = True
            elif cc == "US" and gid in US_CURATED_BY_ID:
                ascii_name, zh, tier, arch = US_CURATED_BY_ID[gid]
                curated = True
            elif cc == "RU" and gid in RU_CURATED_BY_ID:
                ascii_name, zh, tier, arch = RU_CURATED_BY_ID[gid]
                curated = True

            if not zh:
                key = (cc, ascii_name.lower())
                key2 = (cc, name.lower())
                zh = (
                    EXTRA_ZH_BY_KEY.get(key)
                    or EXTRA_ZH_BY_KEY.get(key2)
                    or pick_zh_name(alts, cc, fcode, nbs_cities, nbs_counties, nbs_all)
                )

            if cc == "CN" and not zh and cn_by_norm:
                norm = re.sub(r"[^a-z]", "", ascii_name.lower())
                matched_alts = []
                for suf in ("", "shi", "xian", "qu", "zhen", "jiedao"):
                    for it in cn_by_norm.get(norm + suf, ()):
                        if abs(it[1] - lat) < 0.35 and abs(it[2] - lon) < 0.35:
                            matched_alts.append(it[5])
                if not matched_alts:
                    gx = int(math.floor(lon * 5))
                    gy = int(math.floor(lat * 5))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            for it in cn_grid.get((gx + dx, gy + dy), ()):
                                if (it[1] - lat) ** 2 + (it[2] - lon) ** 2 < 0.008 and it[3][:3].lower() == ascii_name[:3].lower():
                                    matched_alts.append(it[5])
                if matched_alts:
                    zh = pick_zh_name(",".join(matched_alts), "CN", fcode, nbs_cities, nbs_counties, nbs_all)

            if arch is None:
                arch = infer_arch(gid, pop)

            # Promote major regional capitals / very large cities if not explicitly curated
            if not curated and tier == 3:
                if fcode == "PPLC" or (cc == "CN" and pop >= 2_500_000 and fcode in ("PPLA", "PPLA2")):
                    tier = 2
                elif cc == "US" and pop >= 500_000 and fcode in ("PPLA", "PPLA2"):
                    tier = 2
                elif cc == "RU" and pop >= 400_000 and fcode in ("PPLA", "PPLA2"):
                    tier = 2

            raw_by_cc[cc].append({
                "id": gid,
                "en": ascii_name,
                "zh": zh,
                "cc": cc,
                "adm": adm_name,
                "lon": lon,
                "lat": lat,
                "pop": pop,
                "tier": tier,
                "arch": arch,
                "belt": belt,
                "spec": spec,
                "fcode": fcode,
                "curated": curated,
            })

    # Per-country spatial thinning quotas
    # (quota, min_deg)
    COUNTRY_SETTINGS = {
        "CN": (2400, 0.08),
        "US": (1500, 0.16),
        "RU": (650, 0.20),
    }

    selected_by_cc = {}
    for cc in TARGET_COUNTRIES:
        quota, min_deg = COUNTRY_SETTINGS[cc]
        rows = raw_by_cc[cc]

        def sort_key(r):
            fbonus = 3 if r["fcode"] == "PPLC" else 2 if r["fcode"] in ("PPLA", "PPLA2") else 1 if r["fcode"] == "PPLA3" else 0
            zh_bonus = 1 if r["zh"] else 0
            return (r["tier"], 0 if r["curated"] else 1, -fbonus, -zh_bonus, -r["pop"])

        rows.sort(key=sort_key)

        selected = []
        grid = defaultdict(list)

        def too_close(lon, lat, deg):
            cx = int(math.floor(lon / deg))
            cy = int(math.floor(lat / deg))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for ox, oy in grid.get((cx + dx, cy + dy), ()):
                        if (lon - ox) ** 2 + (lat - oy) ** 2 < deg * deg:
                            return True
            return False

        def add_point(lon, lat, deg):
            cx = int(math.floor(lon / deg))
            cy = int(math.floor(lat / deg))
            grid[(cx, cy)].append((lon, lat))

        for r in rows:
            # Ensure every CN town selected has a clean Chinese name
            if cc == "CN" and not r["zh"]:
                continue

            # Always keep all curated Tier 1 & Tier 2 cities
            if r["curated"] or r["tier"] == 1:
                selected.append(r)
                add_point(r["lon"], r["lat"], 0.05)
                continue

            if len(selected) >= quota:
                continue

            eff_deg = min_deg * (0.55 if r["tier"] == 2 else 1.0)
            if too_close(r["lon"], r["lat"], eff_deg):
                continue

            selected.append(r)
            add_point(r["lon"], r["lat"], eff_deg)

        if cc == "CN":
            existing_ids = {r["id"] for r in selected}
            for row in CN_EXTRA_TOWNS:
                gid, en, zh, rcc, adm, lon, lat, pop, tier, arch, belt, spec = row
                if gid not in existing_ids:
                    selected.append({
                        "id": gid,
                        "en": en,
                        "zh": zh,
                        "cc": rcc,
                        "adm": adm,
                        "lon": lon,
                        "lat": lat,
                        "pop": pop,
                        "tier": tier,
                        "arch": arch,
                        "belt": belt,
                        "spec": spec,
                    })

        # Sort final output cleanly: Tier 1 -> Tier 2 -> Tier 3, then descending pop
        selected.sort(key=lambda r: (r["tier"], -r["pop"], r["id"]))
        selected_by_cc[cc] = selected

    return selected_by_cc


def write_outputs(selected_by_cc):
    os.makedirs(OUT_DIR, exist_ok=True)
    meta_countries = {}
    belt_counts = Counter()

    for cc in TARGET_COUNTRIES:
        towns = selected_by_cc[cc]
        rows = [
            [
                r["id"], r["en"], r["zh"], r["cc"], r["adm"],
                r["lon"], r["lat"], r["pop"], r["tier"], r["arch"],
                r["belt"], r["spec"],
            ]
            for r in towns
        ]
        payload = {
            "version": 1,
            "country": cc,
            "fields": FIELDS,
            "towns": rows,
        }
        out_path = os.path.join(OUT_DIR, f"towns-{cc.lower()}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

        t_counts = Counter(r["tier"] for r in towns)
        cc_belts = Counter(r["belt"] for r in towns)
        belt_counts.update(cc_belts)
        with_zh = sum(1 for r in towns if r["zh"])
        with_spec = sum(1 for r in towns if r["spec"])

        meta_countries[cc] = {
            "code": cc,
            "file": f"/data/towns-{cc.lower()}.json",
            "total": len(towns),
            "tiers": {
                "1": t_counts[1],
                "2": t_counts[2],
                "3": t_counts[3],
            },
            "withZh": with_zh,
            "withSpec": with_spec,
            "belts": dict(sorted(cc_belts.items())),
        }

    meta_belts = []
    for b in BELT_DEFS:
        meta_belts.append({
            **b,
            "townCount": belt_counts[b["id"]],
        })

    meta = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "countries": meta_countries,
        "belts": meta_belts,
    }
    meta_path = os.path.join(OUT_DIR, "countries-meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)


def verify_outputs():
    all_ids = set()
    summary = {}

    for cc in TARGET_COUNTRIES:
        out_path = os.path.join(OUT_DIR, f"towns-{cc.lower()}.json")
        with open(out_path, encoding="utf-8") as f:
            data = json.load(f)

        assert data["version"] == 1
        assert data["country"] == cc
        assert data["fields"] == FIELDS

        towns = data["towns"]
        t_counts = Counter()
        trad_found = []

        for row in towns:
            assert len(row) == 12, f"Expected 12-tuple in {cc}, got {len(row)}: {row}"
            gid, en, zh, rcc, adm, lon, lat, pop, tier, arch, belt, spec = row
            assert isinstance(gid, int)
            assert gid not in all_ids, f"Duplicate town ID {gid}"
            all_ids.add(gid)
            assert rcc == cc
            assert tier in (1, 2, 3)
            assert arch in (0, 1, 2, 3, 4, 5)
            assert belt in VALID_BELT_IDS, f"Invalid belt {belt} in {cc} ({en})"
            if cc == "CN" and spec:
                assert spec in VALID_CN_SPECS, f"Invalid CN spec {spec} for {en}"
            if zh and any(ch in TRAD_CHARS_SET for ch in zh):
                trad_found.append((gid, en, zh))
            t_counts[tier] += 1

        assert not trad_found, f"Traditional chars remaining in {cc}: {trad_found[:10]}"
        if cc == "CN":
            empty_zh = [row[1] for row in towns if not row[2]]
            assert not empty_zh, f"CN towns missing zh name: {empty_zh[:10]}"
        size_kb = os.path.getsize(out_path) / 1024
        summary[cc] = (len(towns), dict(t_counts), round(size_kb, 1))

    meta_path = os.path.join(OUT_DIR, "countries-meta.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    assert meta["version"] == 1
    assert set(meta["countries"].keys()) == set(TARGET_COUNTRIES)
    assert {b["id"] for b in meta["belts"]} == VALID_BELT_IDS

    print("=== VERIFICATION PASSED ===")
    print(f"Total unique towns across CN/US/RU: {len(all_ids)}")
    for cc in TARGET_COUNTRIES:
        total, tc, kb = summary[cc]
        print(f"  {cc}: total={total} | T1={tc.get(1,0)}, T2={tc.get(2,0)}, T3={tc.get(3,0)} | {kb} KB")


def main():
    selected = compile_country_data()
    write_outputs(selected)
    verify_outputs()


if __name__ == "__main__":
    main()
