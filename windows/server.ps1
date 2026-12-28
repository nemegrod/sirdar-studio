# Sirdar Studio - local web server for Windows.
# Serves the files in the "app" folder to this computer only.
# It uses the web server that is built into Windows. Nothing is installed.
param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'

# The port is fixed on purpose. The browser stores your diagrams per address,
# port included, so another port would show an empty list of diagrams.
$port = 8642
$url = "http://localhost:$port/"
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app')).TrimEnd('\') + '\'

$types = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.map'  = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.ico'  = 'image/x-icon'
  '.woff2' = 'font/woff2'
  '.woff' = 'font/woff'
  '.ttf'  = 'font/ttf'
  '.txt'  = 'text/plain; charset=utf-8'
}

if (-not (Test-Path -LiteralPath ($root + 'index.html') -PathType Leaf)) {
  Write-Host "The folder 'app' is missing next to this script. Copy the whole folder and try again."
  exit 1
}

# "localhost" makes Windows accept connections from this computer only.
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try {
  $listener.Start()
} catch {
  Write-Host "Could not start: port $port is already in use."
  Write-Host "If Sirdar Studio is already running, open $url in your browser."
  Write-Host "Otherwise close the program that uses port $port and start again."
  exit 1
}

Write-Host "Sirdar Studio is running at $url"
Write-Host "Keep this window open while you use the app. Close it to stop."
if (-not $NoBrowser) { Start-Process $url }

try {
  while ($listener.IsListening) {
    $task = $listener.GetContextAsync()
    while (-not $task.Wait(200)) { }
    $context = $task.Result
    $response = $context.Response
    try {
      $response.Headers['X-Content-Type-Options'] = 'nosniff'
      $response.Headers['Cache-Control'] = 'no-cache'
      $method = $context.Request.HttpMethod
      $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
      if ($path.EndsWith('/')) { $path += 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
      $inside = $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)

      if (-not $context.Request.IsLocal) {
        # Only this computer may use the app, whatever address was asked for.
        $response.StatusCode = 403
      } elseif ($method -ne 'GET' -and $method -ne 'HEAD') {
        $response.StatusCode = 405
      } elseif (-not $inside -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
        $response.StatusCode = 404
      } else {
        $type = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]
        if (-not $type) { $type = 'application/octet-stream' }
        $bytes = [IO.File]::ReadAllBytes($file)
        $response.ContentType = $type
        $response.ContentLength64 = $bytes.Length
        if ($method -eq 'GET') {
          $response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
      }
    } catch {
      # A browser that closes the connection early must not stop the server.
    } finally {
      try { $response.Close() } catch { }
    }
  }
} finally {
  $listener.Stop()
}
