param(
    [Parameter(Mandatory)][string] $Sdk,
    [Parameter(Mandatory)][string] $Jdk,
    [Parameter(Mandatory)][string] $Output,
    [string] $DebugKeystore = (Join-Path $env:USERPROFILE '.android\debug.keystore')
)
$ErrorActionPreference = 'Stop'
$android = Join-Path $Sdk 'platforms\android-36\android.jar'
$buildTools = (Get-ChildItem (Join-Path $Sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
foreach ($required in @($android, (Join-Path $Jdk 'bin\javac.exe'), $DebugKeystore)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Required build input is missing: $required" }
}
$staging = Join-Path ([IO.Path]::GetFullPath($Output)) 'score-midi-companion'
$classes = Join-Path $staging 'classes'
$env:JAVA_HOME = $Jdk
$env:Path = (Join-Path $Jdk 'bin') + ';' + $env:Path
New-Item -ItemType Directory -Force -Path $classes | Out-Null

function Invoke-Checked([string] $Tool, [string[]] $Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool returned $LASTEXITCODE" }
}

Invoke-Checked 'javac.exe' (@('--release','8','-classpath',$android,'-d',$classes) + @(Get-ChildItem $PSScriptRoot -Filter '*.java' | Select-Object -ExpandProperty FullName))
Invoke-Checked 'jar.exe' @('cf',"$staging\classes.jar",'-C',$classes,'.')
Invoke-Checked "$buildTools\d8.bat" @('--min-api','24','--lib',$android,'--output',$staging,"$staging\classes.jar")
Invoke-Checked "$buildTools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$staging\resources.zip")
Invoke-Checked "$buildTools\aapt2.exe" @('link','-I',$android,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'-o',"$staging\unsigned.apk","$staging\resources.zip")
Push-Location $staging
try { Invoke-Checked 'jar.exe' @('uf','unsigned.apk','classes.dex') } finally { Pop-Location }
Invoke-Checked "$buildTools\zipalign.exe" @('-f','4',"$staging\unsigned.apk","$staging\aligned.apk")
$apk = Join-Path $Output 'score-midi-qa.apk'
Invoke-Checked "$buildTools\apksigner.bat" @('sign','--ks',$DebugKeystore,'--ks-key-alias','androiddebugkey','--ks-pass','pass:android','--key-pass','pass:android','--out',$apk,"$staging\aligned.apk")
Invoke-Checked "$buildTools\apksigner.bat" @('verify','--print-certs',$apk)
Write-Output $apk
