// All intentional backend output goes through here, so there are no stray console.log calls to clean up.
function info(message) {
    process.stdout.write(`${message}\n`);
}

function error(message, err) {
    const detail = err ? ` ${err.stack || err}` : "";
    process.stderr.write(`${message}${detail}\n`);
}

module.exports = { info, error };
