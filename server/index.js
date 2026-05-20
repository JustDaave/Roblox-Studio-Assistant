import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { createAssetGenerationRunner } from './aiGraph.js'

const app = express()
const port = Number(process.env.PORT) || 3001

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distDir = path.resolve(__dirname, '../dist')
const defaultOpenAiModel = 'gpt-4.1-nano'

let activeMongoUri = ''

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
)

const assetSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['script', 'object', 'building'],
      required: true,
      index: true,
    },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
)

const aiRequestSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    prompt: { type: String, required: true },
    result: { type: String, required: true },
    assetType: {
      type: String,
      enum: ['script', 'object', 'building'],
      required: true,
    },
    steps: { type: [String], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
)

const Project = mongoose.models.Project || mongoose.model('Project', projectSchema)
const Asset = mongoose.models.Asset || mongoose.model('Asset', assetSchema)
const AIRequest = mongoose.models.AIRequest || mongoose.model('AIRequest', aiRequestSchema)
const runAssetGenerationGraph = createAssetGenerationRunner({
  Asset,
  serializeAsset,
  buildTransientScriptAsset,
  buildNameFromPrompt,
  defaultOpenAiModel,
})

app.use(express.json({ limit: '1mb' }))

app.get('/api/health', async (_req, res) => {
  const settings = getRuntimeConfig()

  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    mongoConfigured: Boolean(settings.mongoUri),
    openAiConfigured: Boolean(settings.openAiApiKey),
    databaseConnected: mongoose.connection.readyState === 1,
  })
})

app.get('/api/settings', async (_req, res, next) => {
  try {
    const settings = getRuntimeConfig()
    res.json(serializeSettings(settings))
  } catch (error) {
    next(error)
  }
})

app.get('/api/projects', async (_req, res, next) => {
  try {
    const settings = await ensureDatabaseConnection()
    const projects = await Project.find({ userId: settings.userId }).sort({ createdAt: -1 }).lean()
    const projectIds = projects.map((project) => project._id)
    const assets = projectIds.length > 0
      ? await Asset.find({ projectId: { $in: projectIds } }).sort({ createdAt: 1 }).lean()
      : []

    const assetsByProjectId = groupAssetsByProject(assets)

    res.json(
      projects.map((project) => serializeProject(project, assetsByProjectId.get(String(project._id)) || []))
    )
  } catch (error) {
    next(error)
  }
})

app.post('/api/projects', async (req, res, next) => {
  try {
    const settings = await ensureDatabaseConnection()
    const name = String(req.body.name || '').trim() || 'Untitled Project'
    const description = String(req.body.description || '').trim()
    const project = await Project.create({
      name,
      description,
      userId: settings.userId,
    })

    res.status(201).json(serializeProject(project.toObject(), []))
  } catch (error) {
    next(error)
  }
})

app.put('/api/projects/:projectId', async (req, res, next) => {
  try {
    await ensureDatabaseConnection()
    const update = {
      name: String(req.body.name || '').trim() || 'Untitled Project',
      description: String(req.body.description || '').trim(),
    }

    const project = await Project.findByIdAndUpdate(req.params.projectId, update, {
      new: true,
      runValidators: true,
    }).lean()

    if (!project) {
      res.status(404).json({ error: 'Project not found' })
      return
    }

    const assets = await Asset.find({ projectId: project._id }).sort({ createdAt: 1 }).lean()
    res.json(serializeProject(project, assets))
  } catch (error) {
    next(error)
  }
})

app.post('/api/assets', async (req, res, next) => {
  try {
    await ensureDatabaseConnection()
    const payload = normalizeAssetPayload(req.body, true)
    const asset = await Asset.create(payload)
    res.status(201).json(serializeAsset(asset.toObject()))
  } catch (error) {
    next(error)
  }
})

app.put('/api/assets/:assetId', async (req, res, next) => {
  try {
    await ensureDatabaseConnection()
    const payload = normalizeAssetPayload(req.body, false)
    const asset = await Asset.findByIdAndUpdate(
      req.params.assetId,
      { $set: payload },
      { new: true, runValidators: true }
    ).lean()

    if (!asset) {
      res.status(404).json({ error: 'Asset not found' })
      return
    }

    res.json(serializeAsset(asset))
  } catch (error) {
    next(error)
  }
})

app.delete('/api/assets/:assetId', async (req, res, next) => {
  try {
    await ensureDatabaseConnection()
    const asset = await Asset.findByIdAndDelete(req.params.assetId).lean()

    if (!asset) {
      res.status(404).json({ error: 'Asset not found' })
      return
    }

    res.json({ id: String(asset._id) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/generate', async (req, res, next) => {
  try {
    const settings = await ensureDatabaseConnection()

    if (!settings.openAiApiKey) {
      res.status(400).json({ error: 'OpenAI API key is not configured' })
      return
    }

    const projectId = String(req.body.projectId || '').trim()
    const assetType = String(req.body.assetType || '').trim()
    const prompt = String(req.body.prompt || '').trim()
    const mode = req.body.mode === 'edit-script' ? 'edit-script' : 'create'
    const projectContext = normalizeProjectContext(req.body.projectContext)
    const targetScript = normalizeScriptContextEntry(req.body.targetScript)
    const contextScripts = normalizeScriptContextList(req.body.contextScripts)

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      res.status(400).json({ error: 'A valid projectId is required' })
      return
    }

    if (!['script', 'object', 'building'].includes(assetType)) {
      res.status(400).json({ error: 'assetType must be script, object, or building' })
      return
    }

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required' })
      return
    }

    if (mode === 'edit-script') {
      if (assetType !== 'script') {
        res.status(400).json({ error: 'edit-script mode only supports script assets' })
        return
      }

      if (!targetScript || !targetScript.content) {
        res.status(400).json({ error: 'A targetScript with content is required for edit-script mode' })
        return
      }
    }

    const generated = await runAssetGenerationGraph({
      projectId,
      apiKey: settings.openAiApiKey,
      model: settings.openAiModel,
      prompt,
      assetType,
      mode,
      projectContext,
      targetScript,
      contextScripts,
    })

    const aiRequest = await AIRequest.create({
      projectId,
      prompt,
      result: generated.resultSummary,
      assetType,
      steps: generated.steps,
    })

    res.status(201).json({
      asset: generated.asset,
      request: {
        id: String(aiRequest._id),
        prompt: aiRequest.prompt,
        result: aiRequest.result,
        assetType: aiRequest.assetType,
        steps: aiRequest.steps,
        createdAt: aiRequest.createdAt.toISOString(),
      },
    })
  } catch (error) {
    next(error)
  }
})

app.use((error, _req, res, _next) => {
  console.error(error)
  const status = error.statusCode || error.status || 500
  res.status(status).json({
    error: error.message || 'Unexpected server error',
  })
})

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDir))

  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.listen(port, () => {
  console.log(`Express server listening on http://localhost:${port}`)
})

function getRuntimeConfig() {
  return {
    mongoUri: typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI.trim() : '',
    openAiApiKey: typeof process.env.OPENAI_API_KEY === 'string' ? process.env.OPENAI_API_KEY.trim() : '',
    openAiModel: typeof process.env.OPENAI_MODEL === 'string' && process.env.OPENAI_MODEL.trim()
      ? process.env.OPENAI_MODEL.trim()
      : defaultOpenAiModel,
    userId: typeof process.env.DEVFORGE_USER_ID === 'string' && mongoose.Types.ObjectId.isValid(process.env.DEVFORGE_USER_ID)
      ? process.env.DEVFORGE_USER_ID
      : String(new mongoose.Types.ObjectId()),
  }
}

function serializeSettings(settings) {
  return {
    openAiModel: settings.openAiModel,
    userId: settings.userId,
    mongoConfigured: Boolean(settings.mongoUri),
    openAiConfigured: Boolean(settings.openAiApiKey),
  }
}

async function ensureDatabaseConnection(settingsOverride) {
  const settings = settingsOverride || getRuntimeConfig()

  if (!settings.mongoUri) {
    const error = new Error('MongoDB URI is not configured')
    error.status = 400
    throw error
  }

  if (mongoose.connection.readyState === 1 && activeMongoUri === settings.mongoUri) {
    return settings
  }

  if (mongoose.connection.readyState !== 0 && activeMongoUri !== settings.mongoUri) {
    await mongoose.disconnect()
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(settings.mongoUri, { dbName: 'devforge' })
    activeMongoUri = settings.mongoUri
  }

  return settings
}

function groupAssetsByProject(assets) {
  const grouped = new Map()

  for (const asset of assets) {
    const projectId = String(asset.projectId)
    const current = grouped.get(projectId) || []
    current.push(asset)
    grouped.set(projectId, current)
  }

  return grouped
}

function serializeProject(project, assets) {
  return {
    id: String(project._id),
    name: project.name,
    description: project.description,
    userId: String(project.userId),
    createdAt: project.createdAt instanceof Date ? project.createdAt.toISOString() : new Date(project.createdAt).toISOString(),
    scripts: assets.filter((asset) => asset.type === 'script').map(serializeAsset),
    objects: assets.filter((asset) => asset.type === 'object').map(serializeAsset),
    buildings: assets.filter((asset) => asset.type === 'building').map(serializeAsset),
  }
}

function serializeAsset(asset) {
  const createdAt = asset.createdAt instanceof Date ? asset.createdAt.toISOString() : new Date(asset.createdAt).toISOString()

  if (asset.type === 'script') {
    return {
      id: String(asset._id),
      name: asset.name,
      language: asset.data?.language || 'lua',
      scriptType: asset.data?.scriptType || 'server',
      content: asset.data?.code || '',
      createdAt,
    }
  }

  if (asset.type === 'object') {
    return {
      id: String(asset._id),
      name: asset.name,
      type: asset.data?.objectType || 'model',
      properties: asset.data?.properties || {
        size: [1, 1, 1],
        color: '#888888',
        material: 'Plastic',
      },
      parts: Array.isArray(asset.data?.parts) ? asset.data.parts : [],
      preview: asset.data?.preview,
      createdAt,
    }
  }

  return {
    id: String(asset._id),
    name: asset.name,
    type: asset.data?.buildingType || 'house',
    layout: asset.data?.layout || {
      width: 20,
      height: 20,
      objects: [],
    },
    structure: Array.isArray(asset.data?.structure) ? asset.data.structure : [],
    createdAt,
  }
}

function normalizeAssetPayload(body, requireProjectId) {
  const type = String(body.type || '').trim()

  if (!['script', 'object', 'building'].includes(type)) {
    const error = new Error('Asset type must be script, object, or building')
    error.status = 400
    throw error
  }

  const payload = {
    name: String(body.name || '').trim() || buildDefaultAssetName(type),
    type,
    data: {},
  }

  if (requireProjectId) {
    const projectId = String(body.projectId || '').trim()
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      const error = new Error('A valid projectId is required')
      error.status = 400
      throw error
    }

    payload.projectId = projectId
  }

  if (type === 'script') {
    payload.data = {
      code: String(body.content || body.data?.code || ''),
      scriptType: String(body.scriptType || body.data?.scriptType || 'server'),
      language: 'lua',
    }
    return payload
  }

  if (type === 'object') {
    payload.data = {
      objectType: String(body.objectType || body.data?.objectType || body.subtype || 'model'),
      properties: normalizeObjectProperties(body.properties || body.data?.properties),
      parts: Array.isArray(body.parts || body.data?.parts) ? (body.parts || body.data?.parts) : [],
    }
    return payload
  }

  payload.data = {
    buildingType: String(body.buildingType || body.data?.buildingType || body.subtype || 'house'),
    layout: normalizeBuildingLayout(body.layout || body.data?.layout),
    structure: Array.isArray(body.structure || body.data?.structure) ? (body.structure || body.data?.structure) : [],
  }
  return payload
}

function normalizeObjectProperties(properties) {
  return {
    size: Array.isArray(properties?.size) ? properties.size.slice(0, 3) : [1, 1, 1],
    color: typeof properties?.color === 'string' ? properties.color : '#888888',
    material: typeof properties?.material === 'string' ? properties.material : 'Plastic',
    position: Array.isArray(properties?.position) ? properties.position.slice(0, 3) : undefined,
  }
}

function normalizeBuildingLayout(layout) {
  return {
    width: Number(layout?.width) > 0 ? Number(layout.width) : 20,
    height: Number(layout?.height) > 0 ? Number(layout.height) : 20,
    objects: Array.isArray(layout?.objects) ? layout.objects : [],
  }
}

function buildDefaultAssetName(type) {
  return `Untitled ${type.charAt(0).toUpperCase()}${type.slice(1)}`
}

function buildNameFromPrompt(prompt, assetType) {
  const normalizedPrompt = String(prompt || '').replace(/[^a-zA-Z0-9\s_-]/g, ' ').trim()
  const tokens = normalizedPrompt
    .split(/\s+/)
    .map((token) => token.toLowerCase())
    .filter(Boolean)

  const leadingStopWords = new Set([
    'make',
    'create',
    'build',
    'generate',
    'write',
    'add',
    'craft',
    'design',
    'script',
    'scripts',
    'a',
    'an',
    'the',
    'me',
  ])
  const trailingStopWords = new Set([
    'that',
    'with',
    'for',
    'to',
    'and',
    'using',
    'in',
    'on',
    'from',
    'of',
    'script',
    'scripts',
  ])

  while (tokens.length > 0 && leadingStopWords.has(tokens[0])) {
    tokens.shift()
  }

  while (tokens.length > 0 && trailingStopWords.has(tokens[tokens.length - 1])) {
    tokens.pop()
  }

  const selectedTokens = tokens.slice(0, 5)
  if (selectedTokens.length === 0) {
    return buildDefaultAssetName(assetType)
  }

  const baseName = selectedTokens
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
    .join('')

  return baseName || buildDefaultAssetName(assetType)
}

function normalizeScriptContextList(entries) {
  if (!Array.isArray(entries)) {
    return []
  }

  return entries
    .map(normalizeScriptContextEntry)
    .filter(Boolean)
}

function normalizeScriptContextEntry(entry) {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const name = typeof entry.name === 'string' ? entry.name.trim() : ''
  const content = typeof entry.content === 'string' ? entry.content : ''
  const scriptType = typeof entry.scriptType === 'string' ? entry.scriptType.trim() : 'server'
  const id = typeof entry.id === 'string' && mongoose.Types.ObjectId.isValid(entry.id)
    ? entry.id
    : undefined

  if (!name && !content) {
    return null
  }

  return {
    id,
    name: name || 'Untitled Script',
    content,
    scriptType: scriptType || 'server',
  }
}

function normalizeProjectContext(entry) {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const name = typeof entry.name === 'string' ? entry.name.trim() : ''
  const description = typeof entry.description === 'string' ? entry.description.trim() : ''

  if (!name && !description) {
    return null
  }

  return {
    name: name || 'Untitled Project',
    description,
  }
}

function buildTransientScriptAsset(targetScript, generated) {
  return {
    _id: targetScript.id ? new mongoose.Types.ObjectId(targetScript.id) : new mongoose.Types.ObjectId(),
    type: 'script',
    name: generated.name || targetScript.name || 'Untitled Script',
    data: {
      code: generated.data?.code || targetScript.content || '',
      scriptType: generated.data?.scriptType || targetScript.scriptType || 'server',
      language: 'lua',
    },
    createdAt: new Date(),
  }
}