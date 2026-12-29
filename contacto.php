<?php
declare(strict_types=1);
ini_set('display_errors','0');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
header('Content-Type: text/html; charset=UTF-8');

function problem(int $code, string $reason): never {
    http_response_code($code);
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contacto · TecniMaster</title><main style="font:18px/1.6 system-ui;max-width:34em;margin:12vh auto;padding:1em"><h1>TecniMaster Security</h1><p>'.$reason.'</p><p><a href="/#contact">Volver al formulario</a> · <a href="tel:+56956100303">Llamar al +56 9 5610 0303</a></p></main></html>';
    exit;
}

function fields(array $data): ?array {
    $result = [];
    foreach (['nombre'=>80,'email'=>120,'telefono'=>18,'vehiculo'=>80,'plan'=>60,'mensaje'=>400] as $key=>$limit) {
        $value=$data[$key]??'';
        if (!is_string($value) || strlen($value)>4*$limit || preg_match('//u',$value)!==1) return null;
        if ($key!=='mensaje' && preg_match('/[\x00-\x1f\x7f]/',$value)) return null;
        $value=trim($value);
        $size=preg_match_all('/./us',$value);
        if ($size>$limit || ($key!=='mensaje' && $size<3)) return null;
        $result[$key]=$value;
    }
    if (($data['consentimiento']??'')!=='Acepta contacto'||($data['_honey']??'')!=='') return null;
    if (!filter_var($result['email'],FILTER_VALIDATE_EMAIL) || preg_match('/[<>,;]/',$result['email'])) return null;
    if (!preg_match('/^\p{L}[\p{L}\p{M}]*(?:[ \x27’\-]\p{L}[\p{L}\p{M}]*)*$/uD',$result['nombre'])) return null;
    if (!preg_match('/^\+?[0-9() -]+$/D',$result['telefono'])) return null;
    $digits=strlen(preg_replace('/\D/','',$result['telefono']));
    if ($digits<8||$digits>15) return null;
    if (!in_array($result['plan'],['Inmovilizador antiportonazo','Corta corriente biométrico','GPS 4G plan rastreo 24/7','Polarizado y/o laminas de seguridad','Necesito orientación'],true)) return null;
    return $result;
}

function reserve(): bool {
    $dir=dirname(__DIR__).'/.tec-limites';
    if (!is_dir($dir) && !@mkdir($dir,0700) && !is_dir($dir)) return false;
    $file=@fopen($dir.'/contacto.json','c+');
    if (!$file || !flock($file,LOCK_EX)) return false;
    try {
        $now=time();
        $rows=json_decode(stream_get_contents($file),true)?:[];
        $rows=array_values(array_filter($rows,fn($row)=>$row[0]>$now-3600));
        $key=hash('sha256',($_SERVER['REMOTE_ADDR']??'').':'.date('Ymd'));
        $same=array_filter($rows,fn($row)=>$row[1]===$key);
        if (count($rows)>=60||count($same)>=6||($same && end($same)[0]>$now-20)) {
            header('Retry-After: 60');
            problem(429,'Hay varias solicitudes recientes. Espera unos minutos antes de intentarlo otra vez.');
        }
        $rows[]=[$now,$key];
        $value=json_encode($rows);
        rewind($file);
        return ftruncate($file,0) && fwrite($file,$value)===strlen($value) && fflush($file);
    } finally {
        flock($file,LOCK_UN);
        fclose($file);
    }
}

$failure='No se pudo enviar tu solicitud. Inténtalo de nuevo o llámanos para cotizar.';
if ($_SERVER['REQUEST_METHOD']!=='POST') {
    header('Allow: POST');
    problem(405,'Para solicitar una cotización, utiliza el formulario de contacto.');
}
if (isset($_SERVER['HTTP_ORIGIN']) && !in_array($_SERVER['HTTP_ORIGIN'],['https://tecnimastersecurity.com','https://www.tecnimastersecurity.com'],true)) problem(403,'Usa el formulario de TecniMaster para enviar tu solicitud.');
if ((int)($_SERVER['CONTENT_LENGTH']??0)>16384) problem(413,'La solicitud es demasiado larga.');
$values=fields($_POST);
if (!$values) problem(422,'Revisa tus datos, el plan y la autorización de contacto antes de enviar.');
if (!function_exists('mail') || !reserve()) problem(503,$failure);
$headers=[
    'From'=>'TecniMaster Security <web@tecnimastersecurity.com>',
    'Reply-To'=>$values['email'],
    'MIME-Version'=>'1.0',
    'Content-Type'=>'text/plain; charset=UTF-8',
    'Content-Transfer-Encoding'=>'base64'
];
$body="Solicitud desde tecnimastersecurity.com\n\n";
foreach ($values as $key=>$value) $body.=ucfirst($key).': '.$value."\n";
$body.="\nEl visitante autorizó el contacto para responder esta solicitud.";
try {
    $ok=mail('cobranzastecnimaster@gmail.com, technicianmaster18@gmail.com','Nueva solicitud desde Tecnimaster Security',chunk_split(base64_encode($body)),$headers);
} catch (Throwable $error) {
    $ok=false;
}
if (!$ok) problem(503,$failure);
header('Location: /confirmacion.html',true,303);
exit;
