/**
 * 省级地区基础库（34 个省级行政区）。
 * 用于“我就在浙江，但不在某个景点”这类场景：只确认地区，不细化到景点。
 * 只放名称、行政中心坐标和一句通用说明，不编造地方史。
 */
const PROVINCE_SEEDS = [
  ['beijing', '北京', '北京市', '北京', 39.9042, 116.4074, ['beijing', '北京市', '京城']],
  ['tianjin', '天津', '天津市', '天津', 39.0842, 117.2009, ['tianjin', '天津市', '津门']],
  ['hebei', '河北', '河北省', '河北', 38.0428, 114.5149, ['hebei', '河北省', '石家庄']],
  ['shanxi', '山西', '山西省', '山西', 37.8706, 112.5489, ['shanxi', '山西省', '太原']],
  ['inner-mongolia', '内蒙古', '内蒙古自治区', '内蒙古', 40.8426, 111.7492, ['neimenggu', 'inner mongolia', '呼和浩特']],
  ['liaoning', '辽宁', '辽宁省', '辽宁', 41.8057, 123.4315, ['liaoning', '辽宁省', '沈阳']],
  ['jilin', '吉林', '吉林省', '吉林', 43.8171, 125.3235, ['jilin', '吉林省', '长春']],
  ['heilongjiang', '黑龙江', '黑龙江省', '黑龙江', 45.8038, 126.5349, ['heilongjiang', '黑龙江省', '哈尔滨']],
  ['shanghai', '上海', '上海市', '上海', 31.2304, 121.4737, ['shanghai', '上海市', '沪']],
  ['jiangsu', '江苏', '江苏省', '江苏', 32.0603, 118.7969, ['jiangsu', '江苏省', '南京']],
  ['zhejiang', '浙江', '浙江省', '浙江', 30.2741, 120.1551, ['zhejiang', '浙江省', '杭州']],
  ['anhui', '安徽', '安徽省', '安徽', 31.8206, 117.2272, ['anhui', '安徽省', '合肥']],
  ['fujian', '福建', '福建省', '福建', 26.0745, 119.2965, ['fujian', '福建省', '福州']],
  ['jiangxi', '江西', '江西省', '江西', 28.682, 115.8579, ['jiangxi', '江西省', '南昌']],
  ['shandong', '山东', '山东省', '山东', 36.6512, 117.1201, ['shandong', '山东省', '济南']],
  ['henan', '河南', '河南省', '河南', 34.7466, 113.6254, ['henan', '河南省', '郑州']],
  ['hubei', '湖北', '湖北省', '湖北', 30.5928, 114.3055, ['hubei', '湖北省', '武汉']],
  ['hunan', '湖南', '湖南省', '湖南', 28.2282, 112.9388, ['hunan', '湖南省', '长沙']],
  ['guangdong', '广东', '广东省', '广东', 23.1291, 113.2644, ['guangdong', '广东省', '广州']],
  ['guangxi', '广西', '广西壮族自治区', '广西', 22.817, 108.3665, ['guangxi', '广西壮族自治区', '南宁']],
  ['hainan', '海南', '海南省', '海南', 20.044, 110.1999, ['hainan', '海南省', '海口']],
  ['chongqing', '重庆', '重庆市', '重庆', 29.563, 106.5516, ['chongqing', '重庆市', '山城']],
  ['sichuan', '四川', '四川省', '四川', 30.5728, 104.0668, ['sichuan', '四川省', '成都']],
  ['guizhou', '贵州', '贵州省', '贵州', 26.647, 106.6302, ['guizhou', '贵州省', '贵阳']],
  ['yunnan', '云南', '云南省', '云南', 25.0389, 102.7183, ['yunnan', '云南省', '昆明']],
  ['tibet', '西藏', '西藏自治区', '西藏', 29.652, 91.1721, ['xizang', 'tibet', '西藏自治区', '拉萨']],
  ['shaanxi', '陕西', '陕西省', '陕西', 34.3416, 108.9398, ['shaanxi', '陕西省', '西安']],
  ['gansu', '甘肃', '甘肃省', '甘肃', 36.0611, 103.8343, ['gansu', '甘肃省', '兰州']],
  ['qinghai', '青海', '青海省', '青海', 36.6171, 101.7782, ['qinghai', '青海省', '西宁']],
  ['ningxia', '宁夏', '宁夏回族自治区', '宁夏', 38.4872, 106.2309, ['ningxia', '宁夏回族自治区', '银川']],
  ['xinjiang', '新疆', '新疆维吾尔自治区', '新疆', 43.8256, 87.6168, ['xinjiang', '新疆维吾尔自治区', '乌鲁木齐']],
  ['hongkong', '香港', '香港特别行政区', '香港', 22.3193, 114.1694, ['hongkong', '香港特别行政区', 'hk']],
  ['macau', '澳门', '澳门特别行政区', '澳门', 22.1987, 113.5439, ['macau', '澳门特别行政区', 'macao']],
  ['taiwan', '台湾', '台湾省', '台湾', 25.033, 121.5654, ['taiwan', '台湾省', '台北']]
];

function normalize(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[·\s,，.。'’"“”\-_/]/g, '');
}

export const REGION_PLACES = PROVINCE_SEEDS.map(
  ([id, name, subtitle, province, lat, lon, aliases]) => ({
    id: `region-${id}`,
    name,
    subtitle,
    province,
    city: null,
    lat,
    lon,
    aliases,
    kinds: ['地区'],
    sceneAffinity: ['city'],
    recommendedDialect: null,
    tagline: `按${name}讲述，不细分景点`,
    intro: `你选择的是${name}，不精确到某个景点。解说会结合照片与${name}的地理位置；资料未收录的历史不编造。`,
    history: '',
    culture: '',
    poem: null,
    food: '',
    custom: '',
    season: '',
    isRegion: true,
    regionLevel: 'province'
  })
);

export function findRegionPlace(query) {
  const q = normalize(query);
  if (!q) return null;
  return (
    REGION_PLACES.find((region) => normalize(region.name) === q) ||
    REGION_PLACES.find((region) => normalize(region.province) === q) ||
    REGION_PLACES.find((region) => normalize(region.subtitle) === q) ||
    REGION_PLACES.find((region) => normalize(region.aliases?.[0]) === q) ||
    null
  );
}
