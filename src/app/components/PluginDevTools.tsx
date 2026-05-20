import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Code, Download, Book, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

interface PluginDevToolsProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PluginDevTools({ isOpen, onClose }: PluginDevToolsProps) {
  const handleExportPlugin = () => {
    try {
      const blob = new Blob([pluginTemplate], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'DevForge.plugin.lua';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Plugin file downloaded');
    } catch (_error) {
      toast.error('Failed to export plugin file');
    }
  };

  const copyToClipboard = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMessage);
    } catch (error) {
      // Fallback for clipboard API
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        toast.success(successMessage);
      } catch (err) {
        toast.error('Failed to copy to clipboard');
      }
      document.body.removeChild(textArea);
    }
  };

    const pluginTemplate = `assert(plugin, "DevForge must run as a Roblox Studio plugin")

  local HttpService = game:GetService("HttpService")
  local Selection = game:GetService("Selection")
  local ScriptEditorService = game:GetService("ScriptEditorService")

  local TOOLBAR_NAME = "DevForge"
  local BUTTON_ID = "DevForgeToggle"
  local WIDGET_ID = "DevForgeMainWidget"
  local SETTINGS_KEYS = {
    apiBaseUrl = "devforge_api_base_url",
    projectId = "devforge_project_id",
  }
  local DEFAULT_API_BASE_URL = "http://127.0.0.1:3001"
  local SCRIPT_TYPE_TARGETS = {
    server = function()
      return game:GetService("ServerScriptService")
    end,
    local_ = function()
      local starterPlayer = game:GetService("StarterPlayer")
      local container = starterPlayer:FindFirstChild("StarterPlayerScripts")
      if not container then
        container = Instance.new("StarterPlayerScripts")
        container.Name = "StarterPlayerScripts"
        container.Parent = starterPlayer
      end
      return container
    end,
    module = function()
      local replicatedStorage = game:GetService("ReplicatedStorage")
      local container = replicatedStorage:FindFirstChild("DevForgeModules")
      if not container then
        container = Instance.new("Folder")
        container.Name = "DevForgeModules"
        container.Parent = replicatedStorage
      end
      return container
    end,
  }

  local toolbar = plugin:CreateToolbar(TOOLBAR_NAME)
  local toggleButton = toolbar:CreateButton(
    BUTTON_ID,
    "Open DevForge sync tools",
    "rbxasset://textures/StudioSharedUI/toolbarArrow.png"
  )
  toggleButton.ClickableWhenViewportHidden = true

  local widgetInfo = DockWidgetPluginGuiInfo.new(
    Enum.InitialDockState.Right,
    true,
    false,
    420,
    620,
    320,
    480
  )

  local widget = plugin:CreateDockWidgetPluginGuiAsync(WIDGET_ID, widgetInfo)
  widget.Title = "DevForge Sync"

  local ui = {}
  local state = {
    apiBaseUrl = plugin:GetSetting(SETTINGS_KEYS.apiBaseUrl) or DEFAULT_API_BASE_URL,
    projectId = plugin:GetSetting(SETTINGS_KEYS.projectId) or "",
    projects = {},
    selectedProject = nil,
    statusMessage = "Ready",
    statusTone = "neutral",
  }

  local function setStatus(message, tone)
    state.statusMessage = message
    state.statusTone = tone or "neutral"
    if ui.statusLabel then
      ui.statusLabel.Text = message
      if tone == "success" then
        ui.statusLabel.TextColor3 = Color3.fromRGB(110, 231, 183)
      elseif tone == "error" then
        ui.statusLabel.TextColor3 = Color3.fromRGB(252, 165, 165)
      else
        ui.statusLabel.TextColor3 = Color3.fromRGB(191, 219, 254)
      end
    end
  end

  local function trim(value)
    return string.match(value or "", "^%s*(.-)%s*$") or ""
  end

  local function normalizeApiBaseUrl(value)
    local normalized = trim(value)
    normalized = normalized:gsub("/+$", "")
    if normalized == "" then
      normalized = DEFAULT_API_BASE_URL
    end
    return normalized
  end

  local function saveSettings()
    plugin:SetSetting(SETTINGS_KEYS.apiBaseUrl, state.apiBaseUrl)
    plugin:SetSetting(SETTINGS_KEYS.projectId, state.projectId)
  end

  local function getProjectScripts(project)
    if typeof(project) ~= "table" then
      return {}
    end

    local scripts = project.scripts
    if typeof(scripts) ~= "table" then
      return {}
    end

    return scripts
  end

  local function findProject(projectId)
    for _, project in ipairs(state.projects) do
      if tostring(project.id) == tostring(projectId) then
        return project
      end
    end

    return nil
  end

  local function getSelectedProject()
    state.selectedProject = findProject(state.projectId)
    return state.selectedProject
  end

  local function buildUrl(path)
    return string.format("%s%s", state.apiBaseUrl, path)
  end

  local function request(method, path, body)
    local requestOptions = {
      Url = buildUrl(path),
      Method = method,
      Headers = {
        ["Content-Type"] = "application/json",
        ["Accept"] = "application/json",
      },
      Timeout = 15,
    }

    if body ~= nil then
      requestOptions.Body = HttpService:JSONEncode(body)
    end

    local ok, responseOrError = pcall(function()
      return HttpService:RequestAsync(requestOptions)
    end)

    if not ok then
      error(string.format("HTTP request failed: %s", tostring(responseOrError)))
    end

    local response = responseOrError
    local decodedBody = nil

    if response.Body and response.Body ~= "" then
      local decodeOk, decodeResult = pcall(function()
        return HttpService:JSONDecode(response.Body)
      end)
      if decodeOk then
        decodedBody = decodeResult
      end
    end

    if not response.Success then
      local errorMessage = response.StatusMessage
      if typeof(decodedBody) == "table" and typeof(decodedBody.error) == "string" then
        errorMessage = decodedBody.error
      end
      error(string.format("%s %s failed (%s): %s", method, path, tostring(response.StatusCode), tostring(errorMessage)))
    end

    return decodedBody or {}
  end

  local function getDestinationForScriptType(scriptType)
    local normalizedType = string.lower(tostring(scriptType or "server"))
    if normalizedType == "local" then
      return SCRIPT_TYPE_TARGETS.local_()
    end
    if normalizedType == "module" then
      return SCRIPT_TYPE_TARGETS.module()
    end
    return SCRIPT_TYPE_TARGETS.server()
  end

  local function findManagedScript(assetId)
    for _, instance in ipairs(game:GetDescendants()) do
      if instance:IsA("LuaSourceContainer") then
        if tostring(instance:GetAttribute("DevForgeAssetId") or "") == tostring(assetId) then
          return instance
        end
      end
    end

    return nil
  end

  local function createScriptInstance(scriptType)
    local normalizedType = string.lower(tostring(scriptType or "server"))
    if normalizedType == "local" then
      return Instance.new("LocalScript")
    end
    if normalizedType == "module" then
      return Instance.new("ModuleScript")
    end
    return Instance.new("Script")
  end

  local function updateScriptSource(scriptInstance, source)
    local ok, errorMessage = pcall(function()
      ScriptEditorService:UpdateSourceAsync(scriptInstance, function()
        return source
      end)
    end)

    if not ok then
      scriptInstance.Source = source
      warn("DevForge: fell back to direct Source update because UpdateSourceAsync failed: " .. tostring(errorMessage))
    end
  end

  local function syncScriptFromAsset(asset, projectId)
    local existing = findManagedScript(asset.id)
    local scriptInstance = existing or createScriptInstance(asset.scriptType)
    local targetParent = getDestinationForScriptType(asset.scriptType)

    scriptInstance.Name = asset.name or "DevForgeScript"
    scriptInstance.Parent = targetParent
    scriptInstance:SetAttribute("DevForgeAssetId", asset.id)
    scriptInstance:SetAttribute("DevForgeProjectId", projectId)
    scriptInstance:SetAttribute("DevForgeScriptType", asset.scriptType or "server")
    updateScriptSource(scriptInstance, asset.content or "")

    return scriptInstance, existing ~= nil
  end

  local function getSelectedLuaSourceContainer()
    for _, instance in ipairs(Selection:Get()) do
      if instance:IsA("LuaSourceContainer") then
        return instance
      end
    end

    return nil
  end

  local function collectProjectSummary(project)
    local scripts = getProjectScripts(project)
    return string.format("%s (%d scripts)", tostring(project.name or "Untitled Project"), #scripts)
  end

  local function renderProjects()
    if not ui.projectList then
      return
    end

    for _, child in ipairs(ui.projectList:GetChildren()) do
      if child:IsA("GuiObject") and child ~= ui.projectListLayout then
        child:Destroy()
      end
    end

    if #state.projects == 0 then
      local emptyLabel = Instance.new("TextLabel")
      emptyLabel.Name = "EmptyProjects"
      emptyLabel.BackgroundTransparency = 1
      emptyLabel.Size = UDim2.new(1, -8, 0, 38)
      emptyLabel.TextXAlignment = Enum.TextXAlignment.Left
      emptyLabel.Font = Enum.Font.SourceSans
      emptyLabel.TextSize = 16
      emptyLabel.TextColor3 = Color3.fromRGB(156, 163, 175)
      emptyLabel.Text = "No DevForge projects returned by the API."
      emptyLabel.Parent = ui.projectList
      ui.projectList.CanvasSize = UDim2.new(0, 0, 0, 44)
      return
    end

    for _, project in ipairs(state.projects) do
      local projectButton = Instance.new("TextButton")
      local isSelected = tostring(project.id) == tostring(state.projectId)
      projectButton.Name = "Project_" .. tostring(project.id)
      projectButton.AutoButtonColor = true
      projectButton.Size = UDim2.new(1, -8, 0, 54)
      projectButton.BackgroundColor3 = isSelected and Color3.fromRGB(37, 99, 235) or Color3.fromRGB(31, 41, 55)
      projectButton.BorderSizePixel = 0
      projectButton.TextXAlignment = Enum.TextXAlignment.Left
      projectButton.Font = Enum.Font.SourceSansSemibold
      projectButton.TextSize = 17
      projectButton.TextColor3 = Color3.fromRGB(255, 255, 255)
      projectButton.Text = "  " .. collectProjectSummary(project)
      projectButton.Parent = ui.projectList

      projectButton.MouseButton1Click:Connect(function()
        state.projectId = tostring(project.id)
        state.selectedProject = project
        if ui.projectIdBox then
          ui.projectIdBox.Text = state.projectId
        end
        saveSettings()
        renderProjects()
        setStatus("Selected project: " .. tostring(project.name), "success")
      end)
    end

    local totalHeight = (#state.projects * 60) + 4
    ui.projectList.CanvasSize = UDim2.new(0, 0, 0, totalHeight)
  end

  local function loadProjects()
    state.apiBaseUrl = normalizeApiBaseUrl(ui.apiBaseUrlBox.Text)
    saveSettings()

    setStatus("Loading DevForge projects...", "neutral")
    local projects = request("GET", "/api/projects")
    if typeof(projects) ~= "table" then
      error("The API returned an invalid projects payload")
    end

    state.projects = projects

    if state.projectId == "" and #projects > 0 then
      state.projectId = tostring(projects[1].id)
      if ui.projectIdBox then
        ui.projectIdBox.Text = state.projectId
      end
    end

    state.selectedProject = getSelectedProject()
    renderProjects()

    if state.selectedProject then
      setStatus("Loaded " .. tostring(#projects) .. " project(s)", "success")
    else
      setStatus("Projects loaded. Select a project to continue.", "success")
    end
  end

  local function pullSelectedProject()
    state.projectId = trim(ui.projectIdBox.Text)
    if state.projectId == "" then
      error("Enter a DevForge project ID before pulling scripts")
    end

    state.selectedProject = findProject(state.projectId)
    if not state.selectedProject then
      loadProjects()
      state.selectedProject = findProject(state.projectId)
    end

    local project = state.selectedProject
    if not project then
      error("Project not found. Refresh projects and confirm the project ID.")
    end

    saveSettings()

    local scripts = getProjectScripts(project)
    if #scripts == 0 then
      setStatus("Selected project has no scripts to import", "neutral")
      return
    end

    local importedCount = 0
    local updatedCount = 0
    for _, asset in ipairs(scripts) do
      local _, existed = syncScriptFromAsset(asset, state.projectId)
      if existed then
        updatedCount += 1
      else
        importedCount += 1
      end
    end

    setStatus(string.format("Pulled %d scripts (%d new, %d updated)", #scripts, importedCount, updatedCount), "success")
  end

  local function pushSelectedScript()
    state.apiBaseUrl = normalizeApiBaseUrl(ui.apiBaseUrlBox.Text)
    state.projectId = trim(ui.projectIdBox.Text)

    if state.projectId == "" then
      error("Enter a DevForge project ID before pushing scripts")
    end

    local selectedScript = getSelectedLuaSourceContainer()
    if not selectedScript then
      error("Select a Script, LocalScript, or ModuleScript in Explorer before pushing")
    end

    local existingAssetId = selectedScript:GetAttribute("DevForgeAssetId")
    local scriptType = tostring(selectedScript:GetAttribute("DevForgeScriptType") or selectedScript.ClassName:gsub("Script$", ""):lower())
    if scriptType == "localscript" then
      scriptType = "local"
    elseif scriptType == "modulescript" then
      scriptType = "module"
    elseif scriptType ~= "local" and scriptType ~= "module" then
      scriptType = "server"
    end

    local payload = {
      type = "script",
      name = selectedScript.Name,
      content = ScriptEditorService:GetEditorSource(selectedScript),
      scriptType = scriptType,
    }

    local savedAsset
    if existingAssetId and tostring(existingAssetId) ~= "" then
      savedAsset = request("PUT", "/api/assets/" .. tostring(existingAssetId), payload)
    else
      payload.projectId = state.projectId
      savedAsset = request("POST", "/api/assets", payload)
    end

    selectedScript:SetAttribute("DevForgeAssetId", savedAsset.id)
    selectedScript:SetAttribute("DevForgeProjectId", state.projectId)
    selectedScript:SetAttribute("DevForgeScriptType", savedAsset.scriptType or scriptType)

    setStatus("Pushed script to DevForge: " .. tostring(savedAsset.name or selectedScript.Name), "success")
  end

  local function runAction(action, pendingMessage)
    setStatus(pendingMessage, "neutral")
    local ok, errorMessage = pcall(action)
    if not ok then
      warn("DevForge plugin error: " .. tostring(errorMessage))
      setStatus(tostring(errorMessage), "error")
    end
  end

  local function makeLabel(parent, text, top, height)
    local label = Instance.new("TextLabel")
    label.BackgroundTransparency = 1
    label.Position = UDim2.new(0, 16, 0, top)
    label.Size = UDim2.new(1, -32, 0, height)
    label.TextXAlignment = Enum.TextXAlignment.Left
    label.TextYAlignment = Enum.TextYAlignment.Center
    label.Font = Enum.Font.SourceSansSemibold
    label.TextSize = 16
    label.TextColor3 = Color3.fromRGB(226, 232, 240)
    label.Text = text
    label.Parent = parent
    return label
  end

  local function makeTextBox(parent, placeholder, top, defaultText)
    local textBox = Instance.new("TextBox")
    textBox.BackgroundColor3 = Color3.fromRGB(17, 24, 39)
    textBox.BorderSizePixel = 0
    textBox.ClearTextOnFocus = false
    textBox.PlaceholderText = placeholder
    textBox.Position = UDim2.new(0, 16, 0, top)
    textBox.Size = UDim2.new(1, -32, 0, 36)
    textBox.Font = Enum.Font.SourceSans
    textBox.TextSize = 18
    textBox.TextColor3 = Color3.fromRGB(255, 255, 255)
    textBox.PlaceholderColor3 = Color3.fromRGB(107, 114, 128)
    textBox.Text = defaultText or ""
    textBox.Parent = parent
    return textBox
  end

  local function makeButton(parent, text, top, callback, backgroundColor)
    local button = Instance.new("TextButton")
    button.AutoButtonColor = true
    button.BackgroundColor3 = backgroundColor or Color3.fromRGB(37, 99, 235)
    button.BorderSizePixel = 0
    button.Position = UDim2.new(0, 16, 0, top)
    button.Size = UDim2.new(1, -32, 0, 38)
    button.Font = Enum.Font.SourceSansSemibold
    button.TextSize = 18
    button.TextColor3 = Color3.fromRGB(255, 255, 255)
    button.Text = text
    button.Parent = parent
    button.MouseButton1Click:Connect(callback)
    return button
  end

  local function buildUi()
    local root = Instance.new("Frame")
    root.Name = "Root"
    root.BackgroundColor3 = Color3.fromRGB(15, 23, 42)
    root.BorderSizePixel = 0
    root.Size = UDim2.fromScale(1, 1)
    root.Parent = widget

    local title = Instance.new("TextLabel")
    title.BackgroundTransparency = 1
    title.Position = UDim2.new(0, 16, 0, 12)
    title.Size = UDim2.new(1, -32, 0, 28)
    title.TextXAlignment = Enum.TextXAlignment.Left
    title.Font = Enum.Font.SourceSansBold
    title.TextSize = 24
    title.TextColor3 = Color3.fromRGB(248, 250, 252)
    title.Text = "DevForge Sync"
    title.Parent = root

    local subtitle = Instance.new("TextLabel")
    subtitle.BackgroundTransparency = 1
    subtitle.Position = UDim2.new(0, 16, 0, 40)
    subtitle.Size = UDim2.new(1, -32, 0, 36)
    subtitle.TextWrapped = true
    subtitle.TextXAlignment = Enum.TextXAlignment.Left
    subtitle.TextYAlignment = Enum.TextYAlignment.Top
    subtitle.Font = Enum.Font.SourceSans
    subtitle.TextSize = 16
    subtitle.TextColor3 = Color3.fromRGB(148, 163, 184)
    subtitle.Text = "Pull scripts from your DevForge project into Studio or push the selected Studio script back to the API."
    subtitle.Parent = root

    makeLabel(root, "API base URL", 88, 20)
    ui.apiBaseUrlBox = makeTextBox(root, DEFAULT_API_BASE_URL, 112, state.apiBaseUrl)
    ui.apiBaseUrlBox.FocusLost:Connect(function()
      state.apiBaseUrl = normalizeApiBaseUrl(ui.apiBaseUrlBox.Text)
      ui.apiBaseUrlBox.Text = state.apiBaseUrl
      saveSettings()
    end)

    makeLabel(root, "Project ID", 158, 20)
    ui.projectIdBox = makeTextBox(root, "Paste a DevForge project id", 182, state.projectId)
    ui.projectIdBox.FocusLost:Connect(function()
      state.projectId = trim(ui.projectIdBox.Text)
      saveSettings()
      renderProjects()
    end)

    makeButton(root, "Refresh Projects", 230, function()
      runAction(loadProjects, "Refreshing DevForge projects...")
    end)
    makeButton(root, "Pull Project Scripts Into Studio", 276, function()
      runAction(pullSelectedProject, "Pulling scripts from DevForge...")
    end, Color3.fromRGB(22, 163, 74))
    makeButton(root, "Push Selected Studio Script", 322, function()
      runAction(pushSelectedScript, "Pushing selected Studio script...")
    end, Color3.fromRGB(234, 88, 12))

    makeLabel(root, "Projects", 372, 20)

    ui.projectList = Instance.new("ScrollingFrame")
    ui.projectList.Name = "ProjectList"
    ui.projectList.BackgroundColor3 = Color3.fromRGB(15, 23, 42)
    ui.projectList.BorderSizePixel = 0
    ui.projectList.Position = UDim2.new(0, 16, 0, 396)
    ui.projectList.Size = UDim2.new(1, -32, 1, -468)
    ui.projectList.AutomaticCanvasSize = Enum.AutomaticSize.None
    ui.projectList.ScrollBarThickness = 6
    ui.projectList.CanvasSize = UDim2.new(0, 0, 0, 0)
    ui.projectList.Parent = root

    ui.projectListLayout = Instance.new("UIListLayout")
    ui.projectListLayout.Padding = UDim.new(0, 6)
    ui.projectListLayout.Parent = ui.projectList

    ui.statusLabel = Instance.new("TextLabel")
    ui.statusLabel.Name = "Status"
    ui.statusLabel.BackgroundColor3 = Color3.fromRGB(30, 41, 59)
    ui.statusLabel.BorderSizePixel = 0
    ui.statusLabel.Position = UDim2.new(0, 16, 1, -52)
    ui.statusLabel.Size = UDim2.new(1, -32, 0, 36)
    ui.statusLabel.TextXAlignment = Enum.TextXAlignment.Left
    ui.statusLabel.Font = Enum.Font.SourceSansSemibold
    ui.statusLabel.TextSize = 16
    ui.statusLabel.Text = ""
    ui.statusLabel.Parent = root

    setStatus(state.statusMessage, state.statusTone)
    renderProjects()
  end

  buildUi()

  toggleButton.Click:Connect(function()
    widget.Enabled = not widget.Enabled
  end)

  widget:GetPropertyChangedSignal("Enabled"):Connect(function()
    toggleButton:SetActive(widget.Enabled)
  end)

  plugin.Unloading:Connect(function()
    widget.Enabled = false
  end)

  task.defer(function()
    runAction(loadProjects, "Loading DevForge projects...")
  end)`;

    const installInstructions = `# Installing DevForge Plugin

1. **Save the Plugin File**
    - Export the plugin from DevForge or copy the Lua code
    - Save it as "DevForge.plugin.lua"

2. **Install in Roblox Studio**
   - Open Roblox Studio
   - Go to Plugins folder:
     - Windows: %LOCALAPPDATA%\\Roblox\\Plugins
     - Mac: ~/Documents/Roblox/Plugins
    - Paste the DevForge.plugin.lua file

3. **Restart Studio**
   - Close and reopen Roblox Studio
   - Look for the DevForge button in the toolbar

  4. **Enable HTTP Requests**
    - In Studio, enable HTTP requests for the place you are editing
    - Or set \
      game:GetService("HttpService").HttpEnabled = true \
      in the Command Bar for unpublished work

  5. **Connect to DevForge**
    - Click the DevForge toolbar button
    - Set the API base URL:
      - Dev mode: http://127.0.0.1:3001
      - Production: your deployed app origin
    - Refresh projects and pick a project
    - Pull scripts into Studio or push the selected script back to DevForge

  6. **How Sync Works**
    - Pulled scripts are tagged with DevForge asset metadata as attributes
    - Pushing a tagged script updates the existing asset
    - Pushing an untagged script creates a new asset in the selected project`;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl h-[85vh] overflow-hidden bg-slate-900 text-white border-slate-700">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Code className="w-5 h-5 text-blue-400" />
            Roblox Plugin Development Tools
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Integrate DevForge with Roblox Studio using our plugin
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="plugin" className="w-full min-h-0 flex-1 overflow-hidden">
          <TabsList className="grid w-full grid-cols-2 bg-slate-800">
            <TabsTrigger value="plugin">Plugin Code</TabsTrigger>
            <TabsTrigger value="install">Installation</TabsTrigger>
          </TabsList>

          <TabsContent value="plugin" className="min-h-0 space-y-4 overflow-hidden">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-400">
                  Export this Lua plugin and install it into Roblox Studio.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      copyToClipboard(pluginTemplate, 'Plugin code copied!');
                    }}
                  >
                    Copy Code
                  </Button>
                  <Button size="sm" onClick={handleExportPlugin}>
                    <Download className="w-4 h-4 mr-2" />
                    Export .lua
                  </Button>
                </div>
              </div>
              <pre className="bg-slate-950 p-4 rounded-lg overflow-auto h-[52vh] text-xs leading-5">
                <code className="block whitespace-pre-wrap break-words text-green-400">{pluginTemplate}</code>
              </pre>
            </div>
          </TabsContent>

          <TabsContent value="install" className="space-y-4">
            <div className="bg-slate-950 p-4 rounded-lg">
              <pre className="text-sm whitespace-pre-wrap text-slate-300">
                {installInstructions}
              </pre>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" asChild>
                <a
                  href="https://create.roblox.com/docs/studio/plugins"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Roblox Plugin Docs
                </a>
              </Button>
              <Button variant="outline" className="flex-1" asChild>
                <a
                  href="https://create.roblox.com/docs/reference/engine/classes/HttpService"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center"
                >
                  <Book className="w-4 h-4 mr-2" />
                  HTTP Request Docs
                </a>
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}