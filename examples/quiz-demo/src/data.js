/* 测评内容数据：全部为原创通用文案，仅用于娱乐。 */
window.QUIZ_DATA = {
  title: '你的周末能量类型',
  subtitle: '6 道题，看看你的周末更需要的能量。',
  brand: '周末能量实验室',
  questions: [
    {
      q: '周六早上自然醒，你第一反应是？',
      options: [
        { label: '看看今天有什么展或市集', scores: { explore: 3, sunny: 1 } },
        { label: '约人吃个早午饭，热闹一下', scores: { sunny: 3, explore: 1 } },
        { label: '再躺十分钟，把觉补回来', scores: { slow: 3, deep: 1 } },
        { label: '打开攒了很久的纪录片', scores: { deep: 3, slow: 1 } }
      ]
    },
    {
      q: '朋友临时问「下午有空吗」，你会？',
      options: [
        { label: '秒回「去哪」，先答应再说', scores: { sunny: 3, explore: 1 } },
        { label: '先问一句「还有谁」', scores: { deep: 2, sunny: 1 } },
        { label: '看心情，可能只想待在家', scores: { slow: 3 } },
        { label: '提议去一个没去过的地方', scores: { explore: 3 } }
      ]
    },
    {
      q: '理想的周末下午更接近哪一种？',
      options: [
        { label: '咖啡馆里各自安静做事', scores: { deep: 3, slow: 1 } },
        { label: '公园野餐，聊天晒太阳', scores: { sunny: 3 } },
        { label: '在家做饭、收拾、发发呆', scores: { slow: 3, deep: 1 } },
        { label: '城市漫步，随便拐进一家店', scores: { explore: 3 } }
      ]
    },
    {
      q: '一条未读消息放了两小时，你通常？',
      options: [
        { label: '看到就回，拖不下去', scores: { sunny: 2, deep: 1 } },
        { label: '想清楚再回，避免来回拉扯', scores: { deep: 3 } },
        { label: '干脆晚点统一处理', scores: { slow: 3 } },
        { label: '边走路边发语音回掉', scores: { explore: 3 } }
      ]
    },
    {
      q: '周日晚上，你更想留下哪种感觉？',
      options: [
        { label: '这周见了不少人，挺充实', scores: { sunny: 3 } },
        { label: '有一件事终于做完了', scores: { deep: 3 } },
        { label: '身体和脑子都慢下来了', scores: { slow: 3 } },
        { label: '发现了一个新去处', scores: { explore: 3 } }
      ]
    },
    {
      q: '如果给下个周末多加一小时，你会用来？',
      options: [
        { label: '多睡一会儿', scores: { slow: 3, deep: 1 } },
        { label: '和朋友多聊一会儿', scores: { sunny: 3 } },
        { label: '把手上那件事收个尾', scores: { deep: 3 } },
        { label: '多走两条没走过的街', scores: { explore: 3, sunny: 1 } }
      ]
    }
  ],
  results: [
    {
      key: 'sunny',
      name: '阳光充电型',
      short: '在人群里回血',
      desc: '你在人群和轻快的节奏里恢复能量。比起一个人待着，一场随意的见面、一次临时起意的小聚，更容易让你觉得周末没有白过。',
      tags: ['爱热闹', '行动派', '氛围担当'],
      colors: ['#F2704B', '#F6B26B'],
      ink: '#3A2118',
      soft: 'rgba(58,33,24,0.72)'
    },
    {
      key: 'deep',
      name: '深潜专注型',
      short: '安静就是充电器',
      desc: '你需要一段不被打断的时间。关掉提醒，钻进一本书、一部片或一件小事里，安静本身就是你的充电方式。',
      tags: ['独处回血', '专注', '慢热'],
      colors: ['#4F5BD5', '#8E7DF0'],
      ink: '#FFFFFF',
      soft: 'rgba(255,255,255,0.82)'
    },
    {
      key: 'slow',
      name: '慢活回血型',
      short: '把节奏调慢一点',
      desc: '你的周末关键词是松下来。睡到自然醒、做顿饭、把屋子收拾舒服，这些看似普通的小事，最能把你从工作节奏里捞出来。',
      tags: ['居家', '松弛感', '慢节奏'],
      colors: ['#3F9C7C', '#8FCFAF'],
      ink: '#12352A',
      soft: 'rgba(18,53,42,0.72)'
    },
    {
      key: 'explore',
      name: '城市探索型',
      short: '靠新鲜感续航',
      desc: '你靠新鲜感充电。换一条路走、进一家没去过的店、看一场临时发现的展，移动和发现会让你的周末变得具体。',
      tags: ['好奇心', '走走停停', '发现欲'],
      colors: ['#E4576F', '#F2A38F'],
      ink: '#3A121C',
      soft: 'rgba(58,18,28,0.72)'
    }
  ]
};
