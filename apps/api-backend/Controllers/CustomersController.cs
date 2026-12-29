using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [Authorize]
    [ApiController]
    public class CustomersController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public CustomersController(ApplicationDbContext context)
        {
            _context = context;
        }

        // GET: api/Customers
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Customer>>> GetCustomers([FromQuery] string? customerType)
        {
            var query = _context.Customers.AsQueryable();
            if (!string.IsNullOrEmpty(customerType))
            {
                query = query.Where(c => c.CustomerType == customerType);
            }
            return await query.ToListAsync();
        }

        // GET: api/Customers/5
        [HttpGet("{id}")]
        public async Task<ActionResult<Customer>> GetCustomer(int id)
        {
            var customer = await _context.Customers.FindAsync(id);

            if (customer == null)
            {
                return NotFound();
            }

            return customer;
        }

        // GET: api/Customers/next-code
        [HttpGet("next-code")]
        public async Task<IActionResult> GetNextCustomerCode()
        {
            var code = await GenerateNextCustomerCodeAsync();
            return Ok(new { code });
        }

        // POST: api/Customers
        [HttpPost]
        public async Task<ActionResult<Customer>> PostCustomer(Customer customer)
        {
            if (string.IsNullOrWhiteSpace(customer.Code))
            {
                customer.Code = await GenerateNextCustomerCodeAsync();
            }
            else
            {
                customer.Code = customer.Code.Trim().ToUpperInvariant();
                bool duplicate = await _context.Customers
                    .AnyAsync(c => c.Code != null && c.Code.ToUpper() == customer.Code);
                if (duplicate)
                {
                    return BadRequest(new { message = $"Customer code '{customer.Code}' already exists. Leave blank to auto-generate a unique code." });
                }
            }

            if (string.IsNullOrWhiteSpace(customer.Status))
            {
                customer.Status = "Active";
            }

            _context.Customers.Add(customer);
            await _context.SaveChangesAsync();

            return CreatedAtAction(nameof(GetCustomer), new { id = customer.Id }, customer);
        }

        // PUT: api/Customers/5
        [HttpPut("{id}")]
        public async Task<IActionResult> PutCustomer(int id, Customer customer)
        {
            if (id != customer.Id)
            {
                return BadRequest();
            }

            var existingCustomer = await _context.Customers.FindAsync(id);
            if (existingCustomer == null)
            {
                return NotFound();
            }

            string? resolvedCode = customer.Code?.Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(resolvedCode))
            {
                resolvedCode = string.IsNullOrWhiteSpace(existingCustomer.Code)
                    ? await GenerateNextCustomerCodeAsync()
                    : existingCustomer.Code;
            }
            else
            {
                bool duplicate = await _context.Customers
                    .AnyAsync(c => c.Id != id && c.Code != null && c.Code.ToUpper() == resolvedCode);
                if (duplicate)
                {
                    return BadRequest(new { message = $"Customer code '{resolvedCode}' already exists. Please use a unique code." });
                }
            }

            // Update properties
            existingCustomer.Name = customer.Name;
            existingCustomer.GSTIN = customer.GSTIN;
            existingCustomer.Address = customer.Address;
            existingCustomer.ContactPerson = customer.ContactPerson;
            existingCustomer.Email = customer.Email;
            existingCustomer.Phone = customer.Phone;
            existingCustomer.City = customer.City;
            existingCustomer.State = customer.State;
            existingCustomer.PAN = customer.PAN;
            existingCustomer.CreditLimit = customer.CreditLimit;
            existingCustomer.PaymentTerms = customer.PaymentTerms;
            existingCustomer.Code = resolvedCode;
            existingCustomer.RateContract = customer.RateContract;
            existingCustomer.Status = customer.Status;
            existingCustomer.CustomerType = customer.CustomerType;

            try
            {
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                if (!CustomerExists(id))
                {
                    return NotFound();
                }
                else
                {
                    throw;
                }
            }

            return NoContent();
        }

        // DELETE: api/Customers/5
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteCustomer(int id)
        {
            var customer = await _context.Customers.FindAsync(id);
            if (customer == null)
            {
                return NotFound();
            }

            _context.Customers.Remove(customer);
            await _context.SaveChangesAsync();

            return NoContent();
        }

        private bool CustomerExists(int id)
        {
            return _context.Customers.Any(e => e.Id == id);
        }

        private async Task<string> GenerateNextCustomerCodeAsync()
        {
            var existingCodes = await _context.Customers
                .Where(c => c.Code != null)
                .Select(c => c.Code!)
                .ToListAsync();

            var maxId = await _context.Customers
                .Select(c => (int?)c.Id)
                .MaxAsync() ?? 0;

            int maxNum = maxId;
            foreach (var code in existingCodes)
            {
                var match = Regex.Match(code.Trim(), @"^CUST\s*-?\s*(\d+)$", RegexOptions.IgnoreCase);
                if (match.Success && int.TryParse(match.Groups[1].Value, out int parsed) && parsed > maxNum)
                {
                    maxNum = parsed;
                }
            }

            var codeSet = new HashSet<string>(existingCodes.Select(c => Regex.Replace(c.Trim().ToUpperInvariant(), @"\s+", "")));
            int candidate = maxNum + 1;
            while (codeSet.Contains($"CUST-{candidate:D4}"))
            {
                candidate++;
            }

            return $"CUST-{candidate:D4}";
        }
    }
}

