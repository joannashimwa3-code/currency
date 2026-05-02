
 

const { createApp, ref, reactive, computed, watch, onMounted } = Vue



const API_URL = 'https://api.exchangerate-api.com/v4/latest/USD'

const CURRENCIES = [
  { code: 'USD', name: 'US Dollar',        flag: '🇺🇸', symbol: '$'  },
  { code: 'EUR', name: 'Euro',             flag: '🇪🇺', symbol: '€'  },
  { code: 'GBP', name: 'British Pound',    flag: '🇬🇧', symbol: '£'  },
  { code: 'JPY', name: 'Japanese Yen',     flag: '🇯🇵', symbol: '¥'  },
  { code: 'CAD', name: 'Canadian Dollar',  flag: '🇨🇦', symbol: 'C$' },
]

const SEED_RATES = {
  USD: 1.0000,
  EUR: 0.9231,
  GBP: 0.7891,
  JPY: 149.82,
  CAD: 1.3612,
}


function fmtCurrency(amount, code) {
  const cur = CURRENCIES.find(c => c.code === code)
  const sym = cur ? cur.symbol : ''
  if (code === 'JPY') return sym + Math.round(amount).toLocaleString()
  return sym + parseFloat(amount).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function randomFeeRate() {
  return parseFloat((0.005 + Math.random() * 0.015).toFixed(4))
}



function convertAmount(amount, from, to, rates) {
  const inUSD = amount / rates[from]
  return inUSD * rates[to]
}

createApp({

  setup() {

   
    const darkMode   = ref(JSON.parse(localStorage.getItem('cx_dark') ?? 'false'))
    const lastUpdate = ref('—')

    const rates     = reactive({ ...SEED_RATES })
    const prevRates = reactive({ ...SEED_RATES })  

  
    const flashFlags = reactive({ USD:false, EUR:false, GBP:false, JPY:false, CAD:false })

    const form = reactive({
      amount: null,
      from:   'USD',
      to:     'EUR',
    })

    const preview = reactive({
      converted: null,
      rate:      0,
      feeRate:   0,
      feeAmt:    0,
    })

  
    const transactions = ref(JSON.parse(localStorage.getItem('cx_transactions') ?? '[]'))

    const portfolioData = reactive(
      JSON.parse(localStorage.getItem('cx_portfolio') ?? '{"totalFees":0,"totalVolume":0}')
    )


    const currencies = computed(() =>
      CURRENCIES.map(c => ({ ...c, flashing: flashFlags[c.code] }))
    )

    const totalFees = computed(() => portfolioData.totalFees.toFixed(2))

    const totalVolume = computed(() => portfolioData.totalVolume.toFixed(2))

    const netPnl = computed(() => -portfolioData.totalFees)

    
    const rateChange = computed(() => {
      const changes = {}
      for (const code of Object.keys(rates)) {
        const prev = prevRates[code] || rates[code]
        changes[code] = ((rates[code] - prev) / prev) * 100
      }
      return changes
    })

    function saveTx() {
      localStorage.setItem('cx_transactions', JSON.stringify(transactions.value))
    }

    function savePortfolio() {
      localStorage.setItem('cx_portfolio', JSON.stringify(portfolioData))
    }

    watch(darkMode, val => localStorage.setItem('cx_dark', JSON.stringify(val)))

    async function fetchRates() {
      try {
        const res  = await fetch(API_URL)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()

        for (const code of Object.keys(rates)) {
          prevRates[code] = rates[code]
        }

        for (const cur of CURRENCIES) {
          if (data.rates[cur.code] !== undefined) {
            rates[cur.code] = data.rates[cur.code]
          }
        }

        lastUpdate.value = new Date().toLocaleTimeString()
        computePreview()
      } catch (err) {
        console.warn('ExchangeRate-API unavailable, using mock rates:', err.message)
        lastUpdate.value = 'Offline (mock data)'
      }
    }

    
    function computePreview() {
      const amount = parseFloat(form.amount)
      if (!amount || amount <= 0 || form.from === form.to) {
        preview.converted = null
        preview.rate      = 0
        preview.feeRate   = 0
        preview.feeAmt    = 0
        return
      }

      if (!preview._lockedFeeRate) {
        preview._lockedFeeRate = randomFeeRate()
      }
      const feeRate = preview._lockedFeeRate

      const feeAmt   = amount * feeRate
      const netAmt   = amount - feeAmt
      const rate     = rates[form.to] / rates[form.from]
      const converted = netAmt * rate

      preview.rate      = rate
      preview.feeRate   = feeRate
      preview.feeAmt    = feeAmt
      preview.converted = converted
    }

   
    function executeConvert() {
      const amount = parseFloat(form.amount)
      if (!amount || amount <= 0) return
      if (form.from === form.to) { alert('Please select different currencies.'); return }

      const feeRate  = randomFeeRate()
      const feeAmt   = amount * feeRate
      const netAmt   = amount - feeAmt
      const rate     = rates[form.to] / rates[form.from]
      const converted = netAmt * rate

      const tx = {
        id:        Date.now(),
        from:      form.from,
        to:        form.to,
        amount,
        feeRate,
        feeAmt,
        rate,
        converted,
        timestamp: new Date().toLocaleString(),
      }

      transactions.value.unshift(tx)
      portfolioData.totalFees   += feeAmt
      portfolioData.totalVolume += amount

      saveTx()
      savePortfolio()

      preview._lockedFeeRate = null
      computePreview()
    }
    
    function fluctuateMarket() {
    
      for (const code of Object.keys(rates)) {
        prevRates[code] = rates[code]
      }

      for (const cur of CURRENCIES) {
        if (cur.code === 'USD') continue  // USD is always 1.0 (base)
        const change = (Math.random() * 0.10) - 0.05   // ±5%
        rates[cur.code] = parseFloat((rates[cur.code] * (1 + change)).toFixed(4))

        // Flash the row
        flashFlags[cur.code] = true
        setTimeout(() => { flashFlags[cur.code] = false }, 600)
      }

      lastUpdate.value = new Date().toLocaleTimeString() + ' (simulated)'
      computePreview()
    }

    // ── Reset Portfolio ────────────────────────────────────────────────────

    function resetPortfolio() {
      if (!confirm('Reset ALL transaction history and portfolio stats? This cannot be undone.')) return
      transactions.value      = []
      portfolioData.totalFees   = 0
      portfolioData.totalVolume = 0

      // Also reset rates to seed
      for (const code of Object.keys(rates)) {
        prevRates[code] = SEED_RATES[code]
        rates[code]     = SEED_RATES[code]
      }

      saveTx()
      savePortfolio()
      computePreview()
    }

    // ── Theme ──────────────────────────────────────────────────────────────

    function toggleTheme() { darkMode.value = !darkMode.value }

    // ── Lifecycle ──────────────────────────────────────────────────────────

    onMounted(() => {
      fetchRates()
    })

    // ── Expose to template ─────────────────────────────────────────────────

    return {
      darkMode, lastUpdate,
      rates, rateChange,
      currencies,
      form, preview,
      transactions,
      totalFees, totalVolume, netPnl,
      fmtCurrency,
      computePreview,
      executeConvert,
      fluctuateMarket,
      resetPortfolio,
      fetchRates,
      toggleTheme,
    }
  }

}).mount('#app')
